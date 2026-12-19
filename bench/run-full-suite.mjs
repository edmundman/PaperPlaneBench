// Full Multi-Mode Frontier Benchmark Suite (v3.0)
// Runs each flagship model across 3 distinct modes:
//   1) zero-shot (1-turn, Generalist, all 7 tracks)
//   2) iterative-5+vision (preserved or run fresh, Generalist, all 7 tracks)
//   3) agentic-specialist (10 tool calls per track across Cruiser, WR Distance, Hang-Time!)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runIterativeEval, evaluateReferences, saveLeaderboard } from "./runner.js";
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

// 1 flagship per provider so the full multi-mode suite finishes briskly and cleanly!
const MODELS = [
  { provider: "openai", model: "gpt-6.3-astra", color: "#10b981" },
  { provider: "anthropic", model: "claude-opus-5-5", color: "#f59e0b" },
  { provider: "gemini", model: "gemini-4-hydrogen", color: "#8b5cf6" },
];

const RESULTS_PATH = path.join(__dirname, "results.json");
const prevEntries = fs.existsSync(RESULTS_PATH)
  ? JSON.parse(fs.readFileSync(RESULTS_PATH, "utf8")).entries
  : [];

// Keep existing iterative-5+vision entries so we don't lose our earlier 6-model vision runs!
const keptIterative = prevEntries.filter((e) => !e.isReference && e.ok && String(e.mode || "").includes("iterative"));
const refs = evaluateReferences(ALL_TRACKS);

async function runModelModes(cfg) {
  const out = [];

  // Mode 1: Zero-Shot (1 turn, no feedback, all 7 tracks — with new relative primitives!)
  console.log(`\n=== [${cfg.model}] Mode 1: Zero-Shot (7 tracks) ===`);
  try {
    const zs = await runIterativeEval({
      provider: cfg.provider,
      model: cfg.model,
      turns: 1,
      tracks: ALL_TRACKS,
      vision: false,
    });
    if (zs.entry) zs.entry.color = cfg.color;
    out.push({ isReference: false, ...zs });
  } catch (e) {
    console.error(`[${cfg.model} zero-shot] ERROR:`, e.message);
  }

  // Mode 3: Agentic Specialist (10 tool calls per track across Cruiser, WR Distance, Hang-Time!)
  console.log(`\n=== [${cfg.model}] Mode 3: Agentic Specialist (3 core tracks, 10 tool calls/track) ===`);
  const specTracks = {};
  const specPlanes = {};
  let sum = 0;
  let bestEntry = null;
  let bestScore = -1;
  const aggUsage = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, apiTimeSec: 0, toolCalls: 0 };
  const aggTax = {};
  const specHistory = [];

  for (const tid of CORE_TRACKS) {
    try {
      const r = await runAgenticEval({
        provider: cfg.provider,
        model: cfg.model,
        tracks: [tid],
        maxSteps: 10,
      });
      if (r.tracks?.[tid]) {
        specTracks[tid] = r.tracks[tid];
        specPlanes[tid] = r.entry;
      }
      sum += r.compositeScore;
      if (r.ok && r.compositeScore > bestScore) {
        bestScore = r.compositeScore;
        bestEntry = r.entry;
      }
      for (const k of Object.keys(aggUsage)) aggUsage[k] = +((aggUsage[k] || 0) + (r.usage?.[k] || 0)).toFixed(2);
      for (const [k, v] of Object.entries(r.failureTaxonomy || {})) aggTax[k] = (aggTax[k] || 0) + v;
      specHistory.push({ turn: specHistory.length + 1, ok: r.ok, code: r.code || null, compositeScore: r.compositeScore, name: `${tid}: ${r.entry?.name || "FAIL"}` });
      console.log(`  [${cfg.model}] Specialist ${tid} OFFICIAL: ${r.ok ? `${r.compositeScore}/100 (${r.entry.name})` : `FAIL ${r.code}`}`);
    } catch (e) {
      console.error(`  [${cfg.model} specialist ${tid}] ERROR:`, e.message);
    }
  }

  if (bestEntry) bestEntry.color = cfg.color;
  out.push({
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
  });

  return out;
}

const fresh = (await Promise.all(MODELS.map(runModelModes))).flat();
const board = saveLeaderboard([...refs, ...keptIterative, ...fresh]);

console.log("\n================ FULL MULTI-MODE PAPERPLANEBENCH LEADERBOARD ================");
for (const r of board.entries) {
  const c = r.tracks?.cruiser ? `${r.tracks.cruiser.meanDist}m (${r.tracks.cruiser.score})` : "—";
  const w = r.tracks?.wr_distance ? `${r.tracks.wr_distance.meanDist}m (${r.tracks.wr_distance.score})` : "—";
  const h = r.tracks?.hang_time ? `${r.tracks.hang_time.meanDur}s (${r.tracks.hang_time.score})` : "—";
  console.log(
    `${String(r.compositeScore).padStart(5)}/100 | ${r.model.padEnd(18)} | ${String(r.mode).padEnd(20)} | Cru ${c.padEnd(14)} · WR ${w.padEnd(14)} · Hang ${h}`,
  );
}
