// PaperPlaneBench Multi-Provider Runner & Leaderboard Builder
// Supports:
//   1) Folder mode (zero API keys): node bench/runner.js --dir bench/submissions
//   2) Live API mode (1-turn Zero-Shot or N-turn Iterative Wind-Tunnel Loop):
//      node bench/runner.js --provider openai --model gpt-4o --turns 5
//      node bench/runner.js --provider anthropic --model claude-3-7-sonnet-latest --turns 5
//      node bench/runner.js --provider gemini --model gemini-2.5-pro --turns 5
//      node bench/runner.js --provider openai --base-url https://openrouter.ai/api/v1 --model deepseek/deepseek-r1 --turns 3

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { judgeSubmission, evaluateTrack } from "./judge.js";
import baselines from "../sim/baselines.json" with { type: "json" };

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROMPT_PATH = path.join(__dirname, "prompt.md");
const RESULTS_PATH = path.join(__dirname, "results.json");
const PALETTE = ["#6366f1", "#ec4899", "#0ea5e9", "#10b981", "#f59e0b", "#8b5cf6", "#14b8a6", "#f43f5e"];

export function loadSystemPrompt() {
  return fs.readFileSync(PROMPT_PATH, "utf8");
}

async function callOpenAI({ model, messages, baseUrl = "https://api.openai.com/v1", apiKey }) {
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, temperature: 0.4 }),
  });
  if (!res.ok) throw new Error(`OpenAI API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

async function callAnthropic({ model, system, messages, apiKey }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({ model, system, messages, max_tokens: 1500, temperature: 0.4 }),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.content?.map((c) => c.text || "").join("\n") || "";
}

async function callGemini({ model, system, messages, apiKey }) {
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.4 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini API ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("\n") || "";
}

export async function runIterativeEval({ provider, model, turns = 1, baseUrl, tracks = ["cruiser", "wr_distance", "hang_time"] }) {
  const system = loadSystemPrompt();
  const trackText =
    tracks.length === 3
      ? "all 3 tracks simultaneously (Everyday Cruiser 80g @ 10-12 m/s, World-Record Distance 100g @ 28-34 m/s, and Hang-Time 80g @ 14-16 m/s pitched 68-76°)"
      : tracks.join(", ");

  const messages = [
    {
      role: "user",
      content: `Design your best single A4 paper airplane optimized for ${trackText}. Return ONLY the valid JSON object.`,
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

  for (let turn = 1; turn <= turns; turn++) {
    console.log(`[${model}] Turn ${turn}/${turns}...`);
    const reply =
      provider === "anthropic"
        ? await callAnthropic({ model, system, messages, apiKey })
        : provider === "gemini"
          ? await callGemini({ model, system, messages, apiKey })
          : await callOpenAI({ model, messages: [{ role: "system", content: system }, ...messages], baseUrl, apiKey });

    const res = judgeSubmission(reply, { tracks, meta: { model } });
    history.push({ turn, ok: res.ok, code: res.code || null, compositeScore: res.compositeScore, name: res.entry?.name || null });
    console.log(`  → ${res.ok ? `OK ${res.compositeScore}/100 (${res.entry.name})` : `FAIL ${res.code}`}`);

    if (!best || res.compositeScore > best.compositeScore || (!best.ok && res.ok)) best = res;
    if (turn < turns) {
      messages.push({ role: "assistant", content: reply });
      messages.push({
        role: "user",
        content: `Flight test results (Turn ${turn}/${turns}):\n${res.feedback}\n\nRevise your design to maximize the score. Return ONLY the updated JSON object.`,
      });
    }
  }

  return { model, provider, mode: turns > 1 ? `iterative-${turns}` : "zero-shot", turns, history, ...best };
}

export function evaluateReferences(tracks = ["cruiser", "wr_distance", "hang_time"]) {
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
      compositeScore: +(sum / tracks.length).toFixed(1),
      entry,
      tracks: resTracks,
    };
  });
}

export function saveLeaderboard(entries) {
  const sorted = [...entries].sort((a, b) => b.compositeScore - a.compositeScore);
  const payload = { version: "1.0", updatedAt: new Date().toISOString(), prompt: loadSystemPrompt(), entries: sorted };
  fs.writeFileSync(RESULTS_PATH, JSON.stringify(payload, null, 2));
  console.log(`Saved ${sorted.length} entries to bench/results.json`);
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

  let existing = [];
  if (fs.existsSync(RESULTS_PATH) && !args.includes("--fresh")) {
    try {
      existing = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8")).entries.filter((e) => !e.isReference);
    } catch {}
  }

  const results = [...evaluateReferences(), ...existing];

  if (dir) {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const raw = fs.readFileSync(path.join(dir, f), "utf8");
      const label = f.replace(/\.json$/i, "");
      const res = judgeSubmission(raw, { meta: { model: label, color: PALETTE[i % PALETTE.length] } });
      const idx = results.findIndex((x) => !x.isReference && x.model === label);
      const record = { isReference: false, model: label, provider: "submission", mode: "zero-shot", ...res };
      if (idx >= 0) results[idx] = record;
      else results.push(record);
      console.log(`[submission] ${label}: ${res.ok ? `${res.compositeScore}/100 (${res.entry.name})` : `FAIL ${res.code}`}`);
    }
  } else if (provider && model) {
    const record = await runIterativeEval({ provider, model, turns, baseUrl });
    const idx = results.findIndex((x) => !x.isReference && x.model === model && x.mode === record.mode);
    if (idx >= 0) results[idx] = { isReference: false, ...record };
    else results.push({ isReference: false, ...record });
  }

  const out = saveLeaderboard(results);
  console.log("\n=== PAPERPLANEBENCH LEADERBOARD ===");
  for (const r of out.entries) {
    const c = r.tracks?.cruiser ? `${r.tracks.cruiser.meanDist}m` : "—";
    const w = r.tracks?.wr_distance ? `${r.tracks.wr_distance.meanDist}m` : "—";
    const h = r.tracks?.hang_time ? `${r.tracks.hang_time.meanDur}s` : "—";
    console.log(`${String(r.compositeScore).padStart(5)} / 100 | ${r.model.padEnd(22)} | ${r.ok ? r.entry.name.padEnd(24) : ("FAIL: " + r.code).padEnd(24)} | Cruiser ${c} · WR ${w} · Hang ${h}`);
  }
}
