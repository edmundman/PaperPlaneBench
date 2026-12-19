// PaperPlaneBench Multi-Provider Runner & Leaderboard Builder (v2.0)
// Supports:
//   - Folder mode (zero API keys): node bench/runner.js --dir bench/submissions
//   - Live API mode (Zero-Shot or N-Turn Iterative, Generalist or Specialist, Text or --vision Multimodal):
//       node bench/runner.js --provider openai --model gpt-6.3-astra --turns 5 --mode specialist --vision
//       node bench/runner.js --provider anthropic --model claude-opus-5-5 --turns 5 --tracks all
//       node bench/runner.js --provider gemini --model gemini-4-carbon --turns 5 --tracks core

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { judgeSubmission, evaluateTrack, TRACKS, CORE_TRACKS, ALL_TRACKS, SIM_VERSION } from "./judge.js";
import { renderFeedbackPngBase64 } from "./render-feedback.mjs";
import baselines from "../sim/baselines.json" with { type: "json" };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROMPT_PATH = path.join(__dirname, "prompt.md");
const RESULTS_PATH = path.join(__dirname, "results.json");
const PALETTE = ["#6366f1", "#ec4899", "#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#14b8a6", "#f43f5e"];

export function loadSystemPrompt() {
  return fs.readFileSync(PROMPT_PATH, "utf8");
}

export function computeSimHash() {
  const hash = crypto.createHash("sha256");
  const simDir = path.resolve(__dirname, "../sim");
  const files = [...fs.readdirSync(simDir).filter((f) => f.endsWith(".js")).sort().map((f) => path.join(simDir, f)), path.join(__dirname, "judge.js"), path.join(__dirname, "schema.js")];
  for (const f of files) hash.update(fs.readFileSync(f));
  return hash.digest("hex").slice(0, 12);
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
  let res = await send(true);
  if (res.status === 400) {
    const txt = await res.text();
    if (/temperature/i.test(txt)) res = await send(false);
    else throw new Error(`OpenAI API 400: ${txt}`);
  }
  if (!res.ok) throw new Error(`OpenAI API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const u = data.usage || {};
  return {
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
}) {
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

  let best = null;
  const history = [];
  const failureCounts = {};
  let validTurns = 0;
  const totals = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, apiTimeSec: 0, simTimeSec: 0 };

  for (let turn = 1; turn <= turns; turn++) {
    console.log(`[${model}] Turn ${turn}/${turns}${vision ? " (vision)" : ""}...`);
    const t0 = performance.now();
    let reply = "", usage = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0 };
    try {
      const resp = await sendTurn({ provider, model, system, messages, baseUrl, apiKey });
      reply = resp.text;
      usage = resp.usage;
    } catch (err) {
      console.error(`  → API_ERROR on Turn ${turn}: ${err.message}`);
      failureCounts.API_ERROR = (failureCounts.API_ERROR || 0) + 1;
      history.push({ turn, ok: false, code: "API_ERROR", error: err.message, compositeScore: 0 });
      break;
    }
    const apiSec = +((performance.now() - t0) / 1000).toFixed(2);
    const tSim = performance.now();
    const res = judgeSubmission(reply, { tracks, meta: { model }, keepSamplePath: vision });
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
      turn,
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

    if (!best || res.compositeScore > best.compositeScore || (!best.ok && res.ok)) best = res;

    if (turn < turns) {
      messages.push({ role: "assistant", content: reply });
      let imageBase64 = null;
      if (vision && res.ok) {
        const firstTrack = res.tracks[tracks[0]];
        imageBase64 = await renderFeedbackPngBase64(res.entry, firstTrack);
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
    mode: `${turns > 1 ? `iterative-${turns}` : "zero-shot"}${vision ? "+vision" : ""}`,
    turns,
    validRate: +((validTurns / turns) * 100).toFixed(1),
    usage: totals,
    failureTaxonomy: failureCounts,
    history,
    ...best,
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

export function saveLeaderboard(entries) {
  const sorted = [...entries].sort((a, b) => b.compositeScore - a.compositeScore);
  const payload = {
    version: SIM_VERSION,
    simHash: computeSimHash(),
    updatedAt: new Date().toISOString(),
    tracks: Object.fromEntries(
      ALL_TRACKS.map((id) => [id, { label: TRACKS[id].label, group: TRACKS[id].group, unit: TRACKS[id].unit }]),
    ),
    prompt: loadSystemPrompt(),
    entries: sorted,
  };
  fs.writeFileSync(RESULTS_PATH, JSON.stringify(payload, null, 2));
  console.log(`Saved ${sorted.length} entries to bench/results.json (simHash=${payload.simHash})`);
  return payload;
}

const isCli =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isCli) {
  const args = process.argv.slice(2);
  const getArg = (flag, def = null) => {
    const i = args.indexOf(flag);
    return i >= 0 && args[i + 1] ? args[i + 1] : def;
  };
  const dir = getArg("--dir");
  const provider = getArg("--provider");
  const model = getArg("--model");
  const baseUrl = getArg("--base-url", "https://api.openai.com/v1");
  const turns = Number(getArg("--turns", "1"));
  const mode = getArg("--mode", "generalist"); // generalist | specialist
  const vision = args.includes("--vision");
  const trackArg = getArg("--tracks", "all");
  const tracks =
    trackArg === "all"
      ? ALL_TRACKS
      : trackArg === "core"
        ? CORE_TRACKS
        : trackArg.split(",").filter((t) => TRACKS[t]);

  let existing = [];
  if (fs.existsSync(RESULTS_PATH) && !args.includes("--fresh")) {
    try {
      existing = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8")).entries.filter((e) => !e.isReference);
    } catch {}
  }

  const results = [...evaluateReferences(tracks), ...existing];

  if (dir) {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const raw = fs.readFileSync(path.join(dir, f), "utf8");
      const label = f.replace(/\.json$/i, "");
      const res = judgeSubmission(raw, { tracks, meta: { model: label, color: PALETTE[i % PALETTE.length] } });
      const idx = results.findIndex((x) => !x.isReference && x.model === label);
      const record = {
        isReference: false,
        model: label,
        provider: "submission",
        mode: "zero-shot",
        validRate: res.ok ? 100 : 0,
        failureTaxonomy: res.ok ? {} : { [res.code]: 1 },
        ...res,
      };
      if (idx >= 0) results[idx] = record;
      else results.push(record);
      console.log(`[submission] ${label}: ${res.ok ? `${res.compositeScore}/100 (${res.entry.name})` : `FAIL ${res.code}`}`);
    }
  } else if (provider && model) {
    if (mode === "specialist") {
      // Run one specialized plane per track and aggregate composite score!
      const perTrack = {};
      let sum = 0;
      let firstEntry = null;
      const taxonomy = {};
      for (const tid of tracks) {
        console.log(`\n--- Specialist Track: ${tid} ---`);
        const r = await runIterativeEval({ provider, model, turns, baseUrl, tracks: [tid], vision });
        if (r.tracks?.[tid]) perTrack[tid] = r.tracks[tid];
        sum += r.compositeScore;
        if (!firstEntry && r.ok) firstEntry = r.entry;
        for (const [k, v] of Object.entries(r.failureTaxonomy || {})) taxonomy[k] = (taxonomy[k] || 0) + v;
      }
      const record = {
        isReference: false,
        ok: Boolean(firstEntry),
        model,
        provider,
        mode: `specialist-${turns}${vision ? "+vision" : ""}`,
        compositeScore: +(sum / tracks.length).toFixed(1),
        entry: firstEntry,
        tracks: perTrack,
        failureTaxonomy: taxonomy,
      };
      results.push(record);
    } else {
      const record = await runIterativeEval({ provider, model, turns, baseUrl, tracks, vision });
      const idx = results.findIndex((x) => !x.isReference && x.model === model && x.mode === record.mode);
      if (idx >= 0) results[idx] = { isReference: false, ...record };
      else results.push({ isReference: false, ...record });
    }
  }

  const out = saveLeaderboard(results);
  console.log(`\n=== PAPERPLANEBENCH LEADERBOARD (${tracks.length} tracks · simHash=${out.simHash}) ===`);
  for (const r of out.entries) {
    const c = r.tracks?.cruiser ? `${r.tracks.cruiser.meanDist}m` : "—";
    const w = r.tracks?.wr_distance ? `${r.tracks.wr_distance.meanDist}m` : "—";
    const h = r.tracks?.hang_time ? `${r.tracks.hang_time.meanDur}s` : "—";
    const ce = r.tracks?.ceiling_cap ? `${r.tracks.ceiling_cap.meanDist}m` : "—";
    console.log(
      `${String(r.compositeScore).padStart(5)} / 100 | ${r.model.padEnd(22)} | ${(r.ok ? r.entry.name : "FAIL:" + r.code).padEnd(22)} | Cru ${c} · WR ${w} · Hang ${h} · Ceil ${ce}`,
    );
  }
}
