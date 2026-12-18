// Run a 6-model Frontier Shootout across all 7 tracks (5-turn iterative + 3-view vision feedback)
// Reads API keys from ../.env or ./.env automatically.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runIterativeEval, evaluateReferences, saveLeaderboard } from "./runner.js";
import { ALL_TRACKS } from "./judge.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
for (const envFile of [path.resolve(__dirname, "../.env"), path.resolve(__dirname, "../../.env")]) {
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
  }
}

const GROUPS = [
  [
    { provider: "openai", model: "gpt-6.3-astra", color: "#10b981" },
    { provider: "openai", model: "gpt-6.2-sol", color: "#14b8a6" },
  ],
  [
    { provider: "anthropic", model: "claude-opus-5-5", color: "#f59e0b" },
    { provider: "anthropic", model: "claude-sonnet-5-5", color: "#ea580c" },
  ],
  [
    { provider: "gemini", model: "gemini-4-carbon", color: "#3b82f6" },
    { provider: "gemini", model: "gemini-4-neon", color: "#8b5cf6" },
  ],
];

const turns = Number(process.argv[2] || "5");
console.log(`Starting 6-model Frontier Shootout (${turns} turns, --vision, all 7 tracks)...`);

const refs = evaluateReferences(ALL_TRACKS);

async function runGroup(list) {
  const out = [];
  for (const cfg of list) {
    try {
      const res = await runIterativeEval({
        provider: cfg.provider,
        model: cfg.model,
        turns,
        tracks: ALL_TRACKS,
        vision: true,
      });
      if (res.entry) res.entry.color = cfg.color;
      out.push({ isReference: false, ...res });
    } catch (e) {
      console.error(`[${cfg.model}] ERROR:`, e.message);
      out.push({
        isReference: false,
        ok: false,
        code: "API_ERROR",
        error: e.message,
        model: cfg.model,
        provider: cfg.provider,
        mode: `iterative-${turns}+vision`,
        compositeScore: 0,
        tracks: {},
        failureTaxonomy: { API_ERROR: 1 },
      });
    }
  }
  return out;
}

const groupResults = await Promise.all(GROUPS.map(runGroup));
const allEntries = [...refs, ...groupResults.flat()];
const board = saveLeaderboard(allEntries);

console.log(`\n================ PAPERPLANEBENCH FRONTIER SHOOTOUT (${turns} turns + vision) ================`);
for (const r of board.entries) {
  const c = r.tracks?.cruiser ? `${r.tracks.cruiser.meanDist}m` : "—";
  const w = r.tracks?.wr_distance ? `${r.tracks.wr_distance.meanDist}m` : "—";
  const h = r.tracks?.hang_time ? `${r.tracks.hang_time.meanDur}s` : "—";
  const ce = r.tracks?.ceiling_cap ? `${r.tracks.ceiling_cap.meanDist}m` : "—";
  const cw = r.tracks?.crosswind ? `${r.tracks.crosswind.meanEffDist}m` : "—";
  const tp = r.tracks?.tail_payload ? `${r.tracks.tail_payload.meanDist}m` : "—";
  const ht = r.tracks?.humid_thin ? `${r.tracks.humid_thin.meanDist}m` : "—";
  console.log(
    `${String(r.compositeScore).padStart(5)}/100 | ${r.model.padEnd(18)} | ${(r.ok ? r.entry.name : "FAIL:" + r.code).slice(0, 22).padEnd(22)} | Cru ${c} · WR ${w} · Hang ${h} · Ceil ${ce} · Wind ${cw} · Pay ${tp} · Hum ${ht}`,
  );
}
