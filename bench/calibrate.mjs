// Recompute the score anchors from the current simulator. No model calls.
// Lower anchor (20 points): the Classic Dart reference. Upper anchor (100 points): 1.1 times the
// best known design for the track, taken over the reference planes and a per-track search
// (two local-search and one random-search run of SEARCH_TURNS development evaluations each,
// with the five best development designs of each run scored on the final grid).
// Usage: node bench/calibrate.mjs [--out bench/calibration.json]
import fs from "node:fs";
import { parseArgs } from "node:util";
import { ALL_TRACKS, TRACKS, evaluateTrack } from "./judge.js";
import { compileSubmission } from "./schema.js";
import { runSearch } from "./search.mjs";
import baselines from "../sim/baselines.json" with { type: "json" };

const SEARCH_TURNS = 120, HEADROOM = 1.1, TOP = 5;
const RUNS = [["local", 1], ["local", 2], ["random", 1]];

const primary = (r, track) => track.metric === "dur" ? r.meanDur : track.metric === "effectiveDist" ? r.meanEffDist : r.meanDist;

export function calibrate(log = console.log) {
  const out = { procedure: { SEARCH_TURNS, HEADROOM, TOP, RUNS }, tracks: {} };
  for (const id of ALL_TRACKS) {
    const track = TRACKS[id];
    const refs = baselines.map(b => ({ name: b.name, value: primary(evaluateTrack(b, id), track) }));
    const dart = refs.find(r => r.name === "Classic Dart").value;
    let best = refs.reduce((a, r) => (r.value > a.value ? r : a));
    for (const [strategy, seed] of RUNS) {
      const run = runSearch({ strategy, tracks: [id], turns: SEARCH_TURNS, seed });
      const top = run.history.filter(h => h.ok).sort((a, b) => b.compositeScore - a.compositeScore).slice(0, TOP);
      for (const h of top) {
        const { entry } = compileSubmission(h.reply, { microns: track.options.microns });
        const value = primary(evaluateTrack(entry, id), track);
        if (value > best.value) best = { name: `${strategy} search seed ${seed}`, value, design: JSON.parse(h.reply) };
      }
    }
    const round = x => Math.round(x * 10) / 10;
    out.tracks[id] = { unit: track.unit, references: Object.fromEntries(refs.map(r => [r.name, round(r.value)])),
      best: { name: best.name, value: round(best.value), ...(best.design ? { design: best.design } : {}) },
      anchors: [round(dart), round(Math.max(best.value * HEADROOM, dart * 1.5))] };
    log(id, JSON.stringify(out.tracks[id].anchors), best.name, round(best.value));
  }
  return out;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const result = calibrate();
  if (values.out) fs.writeFileSync(values.out, JSON.stringify(result, null, 2) + "\n");
}
