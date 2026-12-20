import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { judgeSubmission, evaluateTrack, TRACKS, CORE_TRACKS, ALL_TRACKS, stockFor } from "./judge.js";
import { renderFeedbackPngBase64 } from "./render-feedback.mjs";
import baselines from "../sim/baselines.json" with { type: "json" };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROMPT_PATH = path.join(__dirname, "prompt.md");

export function loadSystemPrompt() {
  return fs.readFileSync(PROMPT_PATH, "utf8");
}

export function computeSimHash() {
  const hash = crypto.createHash("sha256");
  const simDir = path.resolve(__dirname, "../sim");
  const files = [...fs.readdirSync(simDir).filter((f) => f.endsWith(".js") && f !== "field.js").sort().map((f) => path.join(simDir, f)), path.join(__dirname, "judge.js"), path.join(__dirname, "schema.js")];
  for (const f of files) hash.update(path.basename(f) + "\0").update(fs.readFileSync(f));
  return hash.digest("hex");
}

async function callOpenAI({ model, messages, baseUrl = "https://api.openai.com/v1", apiKey }) {
  const send = async (withTemp) => {
    const body = { model, messages, ...(withTemp ? { temperature: 0.4 } : {}) };
    return fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    });
  };
  let temperature = 0.4;
  let res = await send(true);
  if (res.status === 400) {
    const txt = await res.text();
    if (/temperature/i.test(txt)) { temperature = null; res = await send(false); }
    else throw new Error(`OpenAI API 400: ${txt}`);
  }
  if (!res.ok) throw new Error(`OpenAI API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const u = data.usage || {};
  return {
    settings: { model: data.model ?? model, temperature, fingerprint: data.system_fingerprint },
    text: data.choices?.[0]?.message?.content || "",
    usage: {
      inputTokens: u.prompt_tokens || 0,
      outputTokens: u.completion_tokens || 0,
      reasoningTokens: u.completion_tokens_details?.reasoning_tokens || 0,
    },
  };
}

async function callAnthropic({ model, system, messages, apiKey }) {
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
  const send = (withTemp) =>
    fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, system, messages: formatted, max_tokens: 2048, ...(withTemp ? { temperature: 0.4 } : {}) }),
    });
  let res = await send(false);
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const u = data.usage || {};
  return {
    settings: { model: data.model ?? model, max_tokens: 2048, temperature: null },
    text: data.content?.map((c) => c.text || "").join("\n") || "",
    usage: {
      inputTokens: u.input_tokens || 0,
      outputTokens: u.output_tokens || 0,
      reasoningTokens: 0,
    },
  };
}

async function callGemini({ model, system, messages, apiKey }) {
  const contents = messages.map((m) => {
    const parts = [];
    if (m.imageBase64) parts.push({ inlineData: { mimeType: "image/png", data: m.imageBase64 } });
    parts.push({ text: m.content });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature: 0.4, thinkingConfig: { thinkingBudget: 3072 } },
  };
  let res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.status === 400) {
    delete body.generationConfig.thinkingConfig;
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  if (!res.ok) throw new Error(`Gemini API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const u = data.usageMetadata || {};
  return {
    settings: { model: data.modelVersion ?? model, ...body.generationConfig },
    text: data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "",
    usage: {
      inputTokens: u.promptTokenCount || 0,
      outputTokens: u.candidatesTokenCount || 0,
      reasoningTokens: u.thoughtsTokenCount || 0,
    },
  };
}

async function sendTurn({ provider, model, system, messages, baseUrl, apiKey }) {
  if (provider === "anthropic") return callAnthropic({ model, system, messages, apiKey });
  if (provider === "gemini") return callGemini({ model, system, messages, apiKey });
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
  return callOpenAI({ model, messages: oaiMsgs, baseUrl, apiKey });
}

export async function runIterativeEval({
  provider,
  model,
  turns = 1,
  baseUrl,
  tracks = CORE_TRACKS,
  vision = false,
  independent = false,
}) {
  stockFor(tracks);
  if (!Number.isSafeInteger(turns) || turns < 1 || (independent && vision))
    throw Error("Invalid turn count or feedback condition");
  const system = loadSystemPrompt();
  const trackSummary = tracks.map((t) => `- ${TRACKS[t].label}: ${TRACKS[t].brief}`).join("\n");
  const messages = [
    {
      role: "user",
      content: `Design your best A4 paper airplane for:\n${trackSummary}\n\nReturn ONLY the valid JSON object.`,
    },
  ];

  const apiKey =
    provider === "anthropic"
      ? process.env.ANTHROPIC_API_KEY
      : provider === "gemini"
        ? process.env.GEMINI_API_KEY
        : process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error(`Missing API key env var for provider "${provider}"`);

  let best = null, selectedTurn;
  const initialPrompt = messages[0].content;
  const history = [];
  const failureCounts = {};
  let validTurns = 0;
  const totals = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, apiTimeSec: 0, simTimeSec: 0 };

  for (let turn = 1; turn <= turns; turn++) {
    console.log(`[${model}] Turn ${turn}/${turns}${vision ? " (vision)" : ""}...`);
    const t0 = performance.now();
    const { text: reply, usage, settings } = await sendTurn({ provider, model, system, messages, baseUrl, apiKey });
    const apiSec = +((performance.now() - t0) / 1000).toFixed(2);
    const tSim = performance.now();
    const res = judgeSubmission(reply, { tracks, meta: { model }, quick: true, keepSamplePath: vision });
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
      turn, reply, settings, feedback: res.feedback, tracks: res.tracks,
      ok: res.ok,
      code: res.code || null,
      compositeScore: res.compositeScore,
      name: res.entry?.name || null,
      apiTimeSec: apiSec,
      simTimeSec: simSec,
      usage,
    });
    console.log(
      `  → ${res.ok ? `OK ${res.compositeScore}/100 (${res.entry.name})` : `FAIL ${res.code}`} [${apiSec}s · in:${usage.inputTokens} out:${usage.outputTokens}${usage.reasoningTokens ? ` think:${usage.reasoningTokens}` : ""}]`,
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
    usage: totals,
    failureTaxonomy: failureCounts,
    history,
    ...judgeSubmission(history[selectedTurn - 1].reply, { tracks, meta: { model } }),
  };
}

export function evaluateReferences(tracks = ALL_TRACKS) {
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
