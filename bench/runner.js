import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { judgeSubmission, evaluateTrack, TRACKS, CORE_TRACKS, ALL_TRACKS, stockFor } from "./judge.js";
import { renderFeedbackPngBase64 } from "./render-feedback.mjs";
import baselines from "../sim/baselines.json" with { type: "json" };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROMPT_PATH = path.join(__dirname, "prompt.md");

// The example design is the last section of the prompt. The no-example arm measures copying.
export function loadSystemPrompt({ example = true } = {}) {
  const prompt = fs.readFileSync(PROMPT_PATH, "utf8");
  if (example) return prompt;
  const cut = prompt.indexOf("## Example JSON");
  if (cut < 0) throw Error("Prompt has no example section");
  return prompt.slice(0, cut).trimEnd() + "\n";
}

export function computeSimHash() {
  const hash = crypto.createHash("sha256");
  const simDir = path.resolve(__dirname, "../sim");
  const files = [...fs.readdirSync(simDir).filter((f) => f.endsWith(".js") && f !== "field.js").sort().map((f) => path.join(simDir, f)), path.join(__dirname, "judge.js"), path.join(__dirname, "schema.js")];
  for (const f of files) hash.update(path.basename(f) + "\0").update(fs.readFileSync(f));
  return hash.digest("hex");
}

// Every provider gets the same requested temperature and output cap. A parameter the
// endpoint rejects is dropped and the settings actually sent are recorded per call.
export const SAMPLING = { temperature: 0.4, maxOutputTokens: 16000 };

export function apiKeyFor(provider) {
  const name = { anthropic: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY", openai: "OPENAI_API_KEY" }[provider];
  const key = name && process.env[name];
  if (!key) throw new Error(`Missing API key env var for provider "${provider}"`);
  return key;
}

const mentions = (text, key) => (key === "thinkingConfig" ? /thinking/i : new RegExp(key, "i")).test(text);

// Wait out rate limits, overload and dropped connections. An exhausted quota is not transient.
const RETRY_DELAYS = [5, 15, 45, 90];
async function sendWithRetry(label, send) {
  for (let attempt = 0; ; attempt++) {
    const last = attempt === RETRY_DELAYS.length;
    let res, reason;
    try {
      res = await send();
      if (![408, 409, 429, 500, 502, 503, 504, 529].includes(res.status) || last) return res;
      if (/insufficient_quota|billing|credit balance/i.test(await res.clone().text())) return res;
      reason = res.status;
    } catch (error) {
      if (last) throw error;
      reason = error.cause?.code ?? error.message;
    }
    const wait = Math.min(120, Math.max(RETRY_DELAYS[attempt], Number(res?.headers.get("retry-after")) || 0));
    console.log(`  ${label}: ${reason}, retrying in ${wait}s`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
}

// Retry a 400 without each optional parameter the error names. Other client errors are fatal.
export async function postDroppingRejected(label, optional, send) {
  const params = { ...optional };
  for (;;) {
    const res = await sendWithRetry(label, () => send(params));
    if (res.ok) return { data: await res.json(), params };
    const text = await res.text();
    const key = res.status === 400 && Object.keys(params).find((k) => mentions(text, k));
    if (!key) throw new Error(`${label} ${res.status}: ${text}`);
    delete params[key];
  }
}

const TRUNCATED = new Set(["length", "max_tokens", "MAX_TOKENS", "max_output_tokens"]);
export const isTruncated = (stopReason) => TRUNCATED.has(stopReason);

async function callOpenAI({ model, messages, baseUrl = "https://api.openai.com/v1", apiKey, maxOutputTokens }) {
  const { data, params } = await postDroppingRejected(
    "OpenAI API",
    { temperature: SAMPLING.temperature, max_completion_tokens: maxOutputTokens },
    (p) => fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, ...p }),
    }),
  );
  const u = data.usage || {};
  return {
    settings: {
      model: data.model ?? model, temperature: params.temperature ?? null,
      maxOutputTokens: params.max_completion_tokens ?? null, fingerprint: data.system_fingerprint,
    },
    stopReason: data.choices?.[0]?.finish_reason ?? null,
    text: data.choices?.[0]?.message?.content || "",
    usage: {
      inputTokens: u.prompt_tokens || 0,
      outputTokens: u.completion_tokens || 0,
      reasoningTokens: u.completion_tokens_details?.reasoning_tokens || 0,
    },
  };
}

async function callAnthropic({ model, system, messages, apiKey, maxOutputTokens }) {
  const formatted = messages.map((m) => {
    if (!m.imageBase64) return { role: m.role, content: m.content };
    return {
      role: m.role,
      content: [
        { type: "image", source: { type: "base64", media_type: "image/png", data: m.imageBase64 } },
        { type: "text", text: m.content },
      ],
    };
  });
  const { data, params } = await postDroppingRejected(
    "Anthropic API",
    { temperature: SAMPLING.temperature },
    (p) => fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, system, messages: formatted, max_tokens: maxOutputTokens, ...p }),
    }),
  );
  const u = data.usage || {};
  return {
    settings: { model: data.model ?? model, maxOutputTokens, temperature: params.temperature ?? null },
    stopReason: data.stop_reason ?? null,
    text: data.content?.map((c) => c.text || "").join("\n") || "",
    usage: {
      inputTokens: u.input_tokens || 0,
      outputTokens: u.output_tokens || 0,
      reasoningTokens: 0,
    },
  };
}

// Gemini keeps its default thinking budget unless rejected. The key goes in a header, not the URL.
export async function postGemini({ model, body, apiKey }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const { data, params } = await postDroppingRejected("Gemini API", body.generationConfig, (p) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ ...body, generationConfig: p }),
    }),
  );
  return { data, generationConfig: params };
}

async function callGemini({ model, system, messages, apiKey, maxOutputTokens }) {
  const contents = messages.map((m) => {
    const parts = [];
    if (m.imageBase64) parts.push({ inlineData: { mimeType: "image/png", data: m.imageBase64 } });
    parts.push({ text: m.content });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
  const { data, generationConfig } = await postGemini({ model, apiKey, body: {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature: SAMPLING.temperature, maxOutputTokens, thinkingConfig: { thinkingBudget: 3072 } },
  } });
  const u = data.usageMetadata || {};
  return {
    settings: { model: data.modelVersion ?? model, ...generationConfig },
    stopReason: data.candidates?.[0]?.finishReason ?? null,
    text: data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "",
    usage: {
      inputTokens: u.promptTokenCount || 0,
      outputTokens: u.candidatesTokenCount || 0,
      reasoningTokens: u.thoughtsTokenCount || 0,
    },
  };
}

export async function sendTurn({ provider, model, system, messages, baseUrl, apiKey, maxOutputTokens }) {
  if (provider === "anthropic") return callAnthropic({ model, system, messages, apiKey, maxOutputTokens });
  if (provider === "gemini") return callGemini({ model, system, messages, apiKey, maxOutputTokens });
  const oaiMsgs = [
    { role: "system", content: system },
    ...messages.map((m) =>
      m.imageBase64
        ? {
            role: m.role,
            content: [
              { type: "text", text: m.content },
              { type: "image_url", image_url: { url: `data:image/png;base64,${m.imageBase64}` } },
            ],
          }
        : { role: m.role, content: m.content },
    ),
  ];
  return callOpenAI({ model, messages: oaiMsgs, baseUrl, apiKey, maxOutputTokens });
}

export async function runIterativeEval({
  provider,
  model,
  turns = 1,
  baseUrl,
  tracks = CORE_TRACKS,
  vision = false,
  independent = false,
  example = true,
  advice = true,
  maxOutputTokens = SAMPLING.maxOutputTokens,
}) {
  stockFor(tracks);
  if (!Number.isSafeInteger(turns) || turns < 1 || (independent && vision))
    throw Error("Invalid turn count or feedback condition");
  const system = loadSystemPrompt({ example });
  const trackSummary = tracks.map((t) => `- ${TRACKS[t].label}: ${TRACKS[t].brief}`).join("\n");
  const messages = [
    {
      role: "user",
      content: `Design your best A4 paper airplane for:\n${trackSummary}\n\nReturn ONLY the valid JSON object.`,
    },
  ];

  const apiKey = apiKeyFor(provider);

  let best = null, selectedTurn;
  const initialPrompt = messages[0].content;
  const history = [];
  const failureCounts = {};
  let validTurns = 0, truncatedTurns = 0;
  const totals = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, apiTimeSec: 0, simTimeSec: 0 };

  for (let turn = 1; turn <= turns; turn++) {
    console.log(`[${model}] Turn ${turn}/${turns}${vision ? " (vision)" : ""}...`);
    const t0 = performance.now();
    const { text: reply, usage, settings, stopReason } =
      await sendTurn({ provider, model, system, messages, baseUrl, apiKey, maxOutputTokens });
    // A reply cut off by the output cap still scores as given, but is counted apart.
    const truncated = isTruncated(stopReason);
    if (truncated) truncatedTurns++;
    const apiSec = +((performance.now() - t0) / 1000).toFixed(2);
    const tSim = performance.now();
    const res = judgeSubmission(reply, { tracks, meta: { model }, quick: true, keepSamplePath: vision, advice });
    const simSec = +((performance.now() - tSim) / 1000).toFixed(2);

    totals.inputTokens += usage.inputTokens;
    totals.outputTokens += usage.outputTokens;
    totals.reasoningTokens += usage.reasoningTokens;
    totals.apiTimeSec = +(totals.apiTimeSec + apiSec).toFixed(2);
    totals.simTimeSec = +(totals.simTimeSec + simSec).toFixed(2);

    if (res.ok) validTurns++;
    else failureCounts[res.code] = (failureCounts[res.code] || 0) + 1;
    for (const tr of Object.values(res.tracks || {})) {
      for (const f of tr.failures || []) failureCounts[f] = (failureCounts[f] || 0) + 1;
    }

    history.push({
      turn, reply, settings, stopReason, truncated, feedback: res.feedback, tracks: res.tracks,
      ok: res.ok,
      code: res.code || null,
      compositeScore: res.compositeScore,
      name: res.entry?.name || null,
      apiTimeSec: apiSec,
      simTimeSec: simSec,
      usage,
    });
    console.log(
      `  → ${truncated ? "TRUNCATED " : ""}${res.ok ? `OK ${res.compositeScore}/100 (${res.entry.name})` : `FAIL ${res.code}`} [${apiSec}s · in:${usage.inputTokens} out:${usage.outputTokens}${usage.reasoningTokens ? ` think:${usage.reasoningTokens}` : ""}]`,
    );

    if (!best || res.compositeScore > best.compositeScore || (!best.ok && res.ok)) {
      best = res;
      selectedTurn = turn;
    }

    if (turn < turns && !independent) {
      messages.push({ role: "assistant", content: reply });
      let imageBase64 = null;
      if (vision && res.ok) {
        const firstTrack = res.tracks[tracks[0]];
        imageBase64 = await renderFeedbackPngBase64(res.entry, firstTrack);
        if (!imageBase64) throw Error("Vision feedback unavailable");
        history.at(-1).imageBase64 = imageBase64;
      }
      messages.push({
        role: "user",
        content: `Flight test results (Turn ${turn}/${turns}):\n${res.feedback}\n\nRevise your design to maximize the score. Return ONLY the updated JSON object.`,
        ...(imageBase64 ? { imageBase64 } : {}),
      });
    }
  }

  return {
    model,
    provider,
    mode: turns === 1 ? "zero-shot" : independent ? `independent-${turns}` : `iterative-${turns}${vision ? "+vision" : "-text"}`,
    initialPrompt, selectedTurn,
    finalRaw: history[selectedTurn - 1].reply,
    turns,
    validRate: +((validTurns / turns) * 100).toFixed(1),
    truncatedTurns,
    usage: totals,
    failureTaxonomy: failureCounts,
    history,
    ...judgeSubmission(history[selectedTurn - 1].reply, { tracks, meta: { model } }),
  };
}

export function evaluateReferences(tracks = ALL_TRACKS) {
  stockFor(tracks);
  return baselines.map((entry) => {
    const resTracks = {};
    let sum = 0;
    for (const tid of tracks) {
      resTracks[tid] = evaluateTrack(entry, tid);
      sum += resTracks[tid].score;
    }
    return {
      isReference: true,
      ok: true,
      model: entry.model,
      provider: "reference",
      mode: "baseline",
      validRate: 100,
      failureTaxonomy: {},
      compositeScore: +(sum / tracks.length).toFixed(1),
      entry,
      tracks: resTracks,
    };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  import("./experiments.mjs").then(({ main }) => main(process.argv.slice(2)));
}
