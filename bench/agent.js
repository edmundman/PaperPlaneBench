// PaperPlaneBench Agentic Tool-Calling Runner (v4)
// Gives OpenAI, Anthropic, and Gemini models a live engineering sandbox with
// `inspect_geometry`, `simulate_plane`, and `submit_final` tools.

import { extractJson, inspectGeometry } from "./schema.js";
import { judgeSubmission, TRACKS, stockFor } from "./judge.js";
import { SAMPLING, apiKeyFor, isTruncated, loadSystemPrompt, postDroppingRejected, postGemini } from "./runner.js";

// Malformed tool arguments are the model's answer, not an infrastructure failure. Keep the raw
// text as the design so the judge rejects it as invalid JSON.
export function parseToolArguments(text) {
  try {
    const args = JSON.parse(text || "{}");
    if (args && typeof args === "object") return args;
  } catch { /* fall through */ }
  return { design: String(text), malformed: true };
}

// A plain-text reply ends the session only if it contains a parseable design object.
export function textSubmission(text) {
  if (!text) return false;
  try {
    const spec = extractJson(text);
    return ["folds", "actions", "design", "plane", "aircraft"].some((k) => k in spec);
  } catch {
    return false;
  }
}

const TOOL_SCHEMA = [
  {
    name: "inspect_geometry",
    description:
      "Validate a paper airplane JSON design and inspect its exact 3D folded bounds (mm), wingspan, length, area, aspect ratio, ply count, and CG-area offset without running flight simulation.",
    parameters: {
      type: "object",
      properties: {
        design: { type: "object", description: "The full PaperPlaneBench JSON plane specification." },
      },
      required: ["design"],
    },
  },
  {
    name: "simulate_plane",
    description:
      "Run the realistic flexible-paper flight simulator on a design for the target track(s) and return distance, hang time, score (0-100), CG-area offset, range/peak, wing-tip flex, buckling, and diagnostics.",
    parameters: {
      type: "object",
      properties: {
        design: { type: "object", description: "The full PaperPlaneBench JSON plane specification." },
      },
      required: ["design"],
    },
  },
  {
    name: "submit_final",
    description: "Submit your final optimized plane design for official held-out scoring and end the session.",
    parameters: {
      type: "object",
      properties: {
        design: { type: "object", description: "Your final PaperPlaneBench JSON plane specification." },
      },
      required: ["design"],
    },
  },
];

function executeTool(name, args, tracks, model, bestState, advice) {
  const design = args?.design || args;
  if (name === "inspect_geometry") {
    return { done: false, result: inspectGeometry(design, { microns: stockFor(tracks) }) };
  }
  if (name === "simulate_plane") {
    const res = judgeSubmission(design, { tracks, meta: { model }, quick: true, advice });
    if (res.ok && (!bestState.design || res.compositeScore > bestState.quickScore)) {
      bestState.design = design;
      bestState.quickScore = res.compositeScore;
    }
    return {
      done: false,
      result: {
        ok: res.ok,
        code: res.code || null,
        score: res.compositeScore,
        feedback: res.feedback,
      },
      simRes: res,
    };
  }
  if (name === "submit_final") {
    bestState.submitted = design;
    return { done: true, result: { ok: true, status: "submitted" } };
  }
  return { done: false, result: { ok: false, error: `Unknown tool ${name}` } };
}

async function stepOpenAI({ model, system, messages, baseUrl, apiKey, maxOutputTokens }) {
  const tools = TOOL_SCHEMA.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.parameters }));
  const { data, params } = await postDroppingRejected(
    "OpenAI Responses API",
    { temperature: SAMPLING.temperature, max_output_tokens: maxOutputTokens },
    (p) => fetch(`${baseUrl.replace(/\/$/, "")}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, instructions: system, input: messages, tools, ...p }),
    }),
  );
  const output = data.output || [];
  const u = data.usage || {};
  const calls = output
    .filter((o) => o.type === "function_call")
    .map((o) => ({ id: o.call_id, name: o.name, args: parseToolArguments(o.arguments) }));
  const text = output
    .filter((o) => o.type === "message")
    .flatMap((o) => (o.content || []).map((c) => c.text || ""))
    .join("\n");
  return {
    settings: {
      model: data.model ?? model, temperature: params.temperature ?? null, maxOutputTokens: params.max_output_tokens ?? null,
    },
    stopReason: data.status === "incomplete" ? data.incomplete_details?.reason ?? "incomplete" : data.status ?? null,
    rawAssistantMsg: output, // array of response items to append to input
    text,
    calls,
    usage: {
      inputTokens: u.input_tokens || 0,
      outputTokens: u.output_tokens || 0,
      reasoningTokens: u.output_tokens_details?.reasoning_tokens || 0,
    },
  };
}

async function stepAnthropic({ model, system, messages, apiKey, maxOutputTokens }) {
  const tools = TOOL_SCHEMA.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  const { data, params } = await postDroppingRejected(
    "Anthropic API",
    { temperature: SAMPLING.temperature },
    (p) => fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, system, messages, tools, max_tokens: maxOutputTokens, ...p }),
    }),
  );
  const content = data.content || [];
  const u = data.usage || {};
  const calls = content
    .filter((b) => b.type === "tool_use")
    .map((b) => ({ id: b.id, name: b.name, args: b.input || {} }));
  const text = content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  return {
    settings: { model: data.model ?? model, maxOutputTokens, temperature: params.temperature ?? null },
    stopReason: data.stop_reason ?? null,
    rawAssistantMsg: { role: "assistant", content },
    text,
    calls,
    usage: { inputTokens: u.input_tokens || 0, outputTokens: u.output_tokens || 0, reasoningTokens: 0 },
  };
}

async function stepGemini({ model, system, messages, apiKey, maxOutputTokens }) {
  const { data, generationConfig } = await postGemini({ model, apiKey, body: {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages,
    tools: [{ functionDeclarations: TOOL_SCHEMA }],
    generationConfig: { temperature: SAMPLING.temperature, maxOutputTokens, thinkingConfig: { thinkingBudget: 2048 } },
  } });
  const parts = data.candidates?.[0]?.content?.parts || [];
  const u = data.usageMetadata || {};
  const calls = parts
    .filter((p) => p.functionCall)
    .map((p, i) => ({ id: `gem_${Date.now()}_${i}`, name: p.functionCall.name, args: p.functionCall.args || {} }));
  const text = parts.filter((p) => p.text).map((p) => p.text).join("\n");
  return {
    settings: { model: data.modelVersion ?? model, ...generationConfig },
    stopReason: data.candidates?.[0]?.finishReason ?? null,
    rawAssistantMsg: { role: "model", parts },
    text,
    calls,
    usage: {
      inputTokens: u.promptTokenCount || 0,
      outputTokens: u.candidatesTokenCount || 0,
      reasoningTokens: u.thoughtsTokenCount || 0,
    },
  };
}

export async function runAgenticEval({
  provider,
  model,
  tracks,
  maxSteps = 12,
  baseUrl = "https://api.openai.com/v1",
  example = true,
  advice = true,
  maxOutputTokens = SAMPLING.maxOutputTokens,
}) {
  stockFor(tracks);
  if (!Number.isSafeInteger(maxSteps) || maxSteps < 1) throw Error("Invalid tool budget");
  const system =
    loadSystemPrompt({ example }) +
    `\n\n## Agentic Engineering Sandbox\nYou have up to ${maxSteps} tool calls including submission. Calls after submission or the budget are ignored. If you omit submission, the best valid development design is used. Use \`inspect_geometry\` and \`simulate_plane\` to run controlled scientific ablations (sweep wing geometry, keel height/taper, camber, reflex, washout, winglets, elevons), then call \`submit_final\` with your best design!`;

  const trackSummary = tracks.map((t) => `- ${TRACKS[t].label}: ${TRACKS[t].brief}`).join("\n");
  const userText = `Design the highest-scoring A4 paper airplane for:\n${trackSummary}\n\nUse your tools to iterate and optimize, then call submit_final.`;

  const apiKey = apiKeyFor(provider);

  const messages =
    provider === "gemini"
      ? [{ role: "user", parts: [{ text: userText }] }]
      : [{ role: "user", content: userText }];

  const totals = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, apiTimeSec: 0, toolCalls: 0 };
  const bestState = { design: null, quickScore: -1, submitted: null, via: null };
  let truncatedSteps = 0;
  const history = [], trace = [];
  const failureCounts = {};
  let validSims = 0;
  let totalSims = 0;

  for (let step = 1; step <= maxSteps; step++) {
    const t0 = performance.now();
    const handler = { anthropic: stepAnthropic, gemini: stepGemini, openai: stepOpenAI }[provider];
    const resp = await handler({ model, system, messages, baseUrl, apiKey, maxOutputTokens });
    const truncated = isTruncated(resp.stopReason);
    if (truncated) truncatedSteps++;
    trace.push({
      assistant: resp.rawAssistantMsg, text: resp.text, stopReason: resp.stopReason, truncated,
      usage: resp.usage, settings: resp.settings, tools: [],
    });
    const apiSec = +((performance.now() - t0) / 1000).toFixed(2);
    totals.inputTokens += resp.usage.inputTokens;
    totals.outputTokens += resp.usage.outputTokens;
    totals.reasoningTokens += resp.usage.reasoningTokens;
    totals.apiTimeSec = +(totals.apiTimeSec + apiSec).toFixed(2);

    if (Array.isArray(resp.rawAssistantMsg)) messages.push(...resp.rawAssistantMsg);
    else messages.push(resp.rawAssistantMsg);

    if (!resp.calls.length) {
      // A reply with a parseable design instead of a tool call is a final submission.
      if (textSubmission(resp.text)) {
        bestState.submitted = resp.text;
        bestState.via = "raw-text";
        break;
      }
      if (provider === "gemini") {
        messages.push({ role: "user", parts: [{ text: "Please call simulate_plane or submit_final with your JSON design." }] });
      } else {
        messages.push({ role: "user", content: "Please call simulate_plane or submit_final with your JSON design." });
      }
      continue;
    }

    let finished = false;
    const toolResultsForAnthropic = [];
    const toolPartsForGemini = [];

    for (const call of resp.calls) {
      if (finished || totals.toolCalls >= maxSteps) break;
      totals.toolCalls++;
      const out = executeTool(call.name, call.args, tracks, model, bestState, advice);
      if (call.name === "submit_final") bestState.via = "submitted";
      trace.at(-1).tools.push({ name: call.name, args: call.args, result: out.result });
      if (call.name === "simulate_plane") {
        totalSims++;
        if (out.simRes?.ok) validSims++;
        else if (out.simRes?.code) failureCounts[out.simRes.code] = (failureCounts[out.simRes.code] || 0) + 1;
        history.push({
          turn: totalSims,
          ok: Boolean(out.simRes?.ok),
          code: out.simRes?.code || null,
          compositeScore: out.simRes?.compositeScore || 0,
          name: out.simRes?.entry?.name || null,
        });
        console.log(
          `  [${model}][${tracks.join(",")}] sim #${totalSims} (step ${step}): ${out.simRes?.ok ? `${out.simRes.compositeScore}/100 (${out.simRes.entry.name})` : `FAIL ${out.simRes?.code}`}`,
        );
      }
      if (out.done) finished = true;

      if (provider === "openai") {
        messages.push({ type: "function_call_output", call_id: call.id, output: JSON.stringify(out.result) });
      } else if (provider === "anthropic") {
        toolResultsForAnthropic.push({ type: "tool_result", tool_use_id: call.id, content: JSON.stringify(out.result) });
      } else if (provider === "gemini") {
        toolPartsForGemini.push({ functionResponse: { name: call.name, response: out.result } });
      }
    }

    if (provider === "anthropic" && toolResultsForAnthropic.length) {
      messages.push({ role: "user", content: toolResultsForAnthropic });
    } else if (provider === "gemini" && toolPartsForGemini.length) {
      messages.push({ role: "user", parts: toolPartsForGemini });
    }

    if (finished || totals.toolCalls >= maxSteps) break;
  }

  // Run official full held-out evaluation on submitted (or best simulated) design!
  const finalRaw = bestState.submitted ?? bestState.design;
  const official = finalRaw != null
    ? judgeSubmission(finalRaw, { tracks, meta: { model }, quick: false })
    : { ok: false, code: "NO_SUBMISSION", error: "Model did not produce a valid design", compositeScore: 0, tracks: {} };
  return {
    model,
    provider,
    mode: `agentic-${maxSteps}`,
    system, userText, trace, finalRaw, selection: bestState.submitted != null ? bestState.via : "development",
    turns: trace.length,
    truncatedSteps,
    validRate: totalSims ? +((validSims / totalSims) * 100).toFixed(1) : official.ok ? 100 : 0,
    usage: totals,
    failureTaxonomy: failureCounts,
    history,
    ...official,
  };
}
