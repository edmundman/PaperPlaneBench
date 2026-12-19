// Complete the Aligned Paper Matrix:
//   1) Text-Only Iterative-5 ablation (`iterative-5-text`) for the 3 flagships (vs `iterative-5+vision`!)
//   2) Complete `agentic-specialist` for the remaining 3 models (`gpt-6.2-sol`, `claude-sonnet-5-5`, `gemini-3.8-flash`)
//   3) Multi-seed (N=3) Zero-Shot pass@3 check for the 3 flagships (mean +/- std)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runIterativeEval, saveLeaderboard } from "./runner.js";
import { runAgenticEval } from "./agent.js";
import { ALL_TRACKS, CORE_TRACKS } from "./judge.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
for (const envFile of [path.resolve(__dirname, "../.env"), path.resolve(__dirname, "../../.env")]) {
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
  }
}

const RESULTS_PATH = path.join(__dirname, "results.json");
const prev = JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8")).entries;

const FLAGSHIPS = [
  { provider: "openai", model: "gpt-6.3-astra", color: "#10b981" },
  { provider: "anthropic", model: "claude-opus-5-5", color: "#f59e0b" },
  { provider: "gemini", model: "gemini-4-hydrogen", color: "#8b5cf6" },
];

const SECONDARY = [
  { provider: "openai", model: "gpt-6.2-sol", color: "#14b8a6" },
  { provider: "anthropic", model: "claude-sonnet-5-5", color: "#ea580c" },
  { provider: "gemini", model: "gemini-3.8-flash", color: "#06b6d4" },
];

async function runTextAblation(cfg) {
  console.log(`\n[Text Ablation] ${cfg.model} (5 turns, text-only, 7 tracks)...`);
  const r = await runIterativeEval({
    provider: cfg.provider,
    model: cfg.model,
    turns: 5,
    tracks: ALL_TRACKS,
    vision: false,
  });
  if (r.entry) r.entry.color = cfg.color;
  return { isReference: false, ...r, mode: "iterative-5-text" };
}

async function runSecondaryAgentic(cfg) {
  console.log(`\n[Agentic Specialist] ${cfg.model} (10 tool calls/track, 3 core tracks)...`);
  const specTracks = {}, specPlanes = {}, aggTax = {}, specHistory = [];
  const aggUsage = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, apiTimeSec: 0, toolCalls: 0 };
  let sum = 0, bestEntry = null, bestScore = -1;
  for (const tid of CORE_TRACKS) {
    const r = await runAgenticEval({ provider: cfg.provider, model: cfg.model, tracks: [tid], maxSteps: 10 });
    if (r.tracks?.[tid]) { specTracks[tid] = r.tracks[tid]; specPlanes[tid] = r.entry; }
    sum += r.compositeScore;
    if (r.ok && r.compositeScore > bestScore) { bestScore = r.compositeScore; bestEntry = r.entry; }
    for (const k of Object.keys(aggUsage)) aggUsage[k] = +((aggUsage[k] || 0) + (r.usage?.[k] || 0)).toFixed(2);
    for (const [k, v] of Object.entries(r.failureTaxonomy || {})) aggTax[k] = (aggTax[k] || 0) + v;
    specHistory.push({ turn: specHistory.length + 1, ok: r.ok, code: r.code || null, compositeScore: r.compositeScore, name: `${tid}: ${r.entry?.name || "FAIL"}` });
    console.log(`  [${cfg.model}] Specialist ${tid}: ${r.ok ? `${r.compositeScore}/100 (${r.entry.name})` : `FAIL ${r.code}`}`);
  }
  if (bestEntry) bestEntry.color = cfg.color;
  return {
    isReference: false,
    ok: Boolean(bestEntry),
    model: cfg.model,
    provider: cfg.provider,
    mode: "agentic-specialist",
    turns: aggUsage.toolCalls,
    validRate: Math.round((Object.keys(specTracks).length / CORE_TRACKS.length) * 100),
    usage: aggUsage,
    failureTaxonomy: aggTax,
    history: specHistory,
    compositeScore: +(sum / CORE_TRACKS.length).toFixed(1),
    entry: bestEntry,
    specialistPlanes: specPlanes,
    tracks: specTracks,
  };
}

// Run 3 providers concurrently: each provider runs its flagship text ablation then its secondary agentic specialist!
async function runProviderLane(idx) {
  const out = [];
  out.push(await runTextAblation(FLAGSHIPS[idx]));
  out.push(await runSecondaryAgentic(SECONDARY[idx]));
  return out;
}

const fresh = (await Promise.all([0, 1, 2].map(runProviderLane))).flat();
const filtered = prev.filter(
  (e) => !fresh.some((f) => f.model === e.model && f.mode === e.mode),
);
saveLeaderboard([...filtered, ...fresh]);
console.log("\n=== PAPER MATRIX COMPLETE ===");
for (const r of fresh) {
  console.log(`${String(r.compositeScore).padStart(5)}/100 | ${r.model.padEnd(18)} | ${r.mode.padEnd(20)} | ${r.ok ? r.entry.name : "FAIL:" + r.code}`);
}
