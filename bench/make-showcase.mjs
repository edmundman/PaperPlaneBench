// Build bench/showcase.json for the site and 3D arena from the current simulator. No model calls.
// It contains the reference planes, the best designs found by bench/calibrate.mjs, real-world
// record designs and the model results in bench/leaderboard.json.
// Usage: node bench/make-showcase.mjs
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { ALL_TRACKS, TRACKS, SIM_VERSION, evaluateTrack } from "./judge.js";
import { compileSubmission } from "./schema.js";
import { computeSimHash } from "./runner.js";

// Worker threads score one plane on one track at a time; the main thread assembles the file.
if (!isMainThread) {
  parentPort.on("message", ({ job, entry, id }) => parentPort.postMessage({ job, result: strip(evaluateTrack(entry, id)) }));
} else await main();

function strip({ trials, samplePath, ...rest }) {
  return rest;
}

async function main() {
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (f) => JSON.parse(fs.readFileSync(root + f, "utf8"));
const baselines = read("sim/baselines.json"), calibration = read("bench/calibration.json");
const SEARCH_COLORS = ["#0891b2", "#7c3aed", "#ca8a04", "#db2777", "#16a34a", "#ea580c", "#475569"];
const MODELS_IN_RACE = 5;

const queue = [], waiting = new Map();
const workers = Array.from({ length: Math.max(1, Math.min(8, os.availableParallelism() - 3)) }, () => new Worker(new URL(import.meta.url)));
const next = (w) => {
  const task = queue.shift();
  if (task) w.postMessage(task);
  else w.idle = true;
};
const fail = (error) => { console.error(error); process.exit(1); };
for (const w of workers) {
  w.idle = true;
  w.on("error", fail);
  w.on("message", ({ job, result }) => { waiting.get(job)(result); waiting.delete(job); next(w); });
}
let jobs = 0;
const evaluate = (entry, id) => new Promise((resolve) => {
  waiting.set(++jobs, resolve);
  queue.push({ job: jobs, entry, id });
  const w = workers.find((x) => x.idle);
  if (w) { w.idle = false; next(w); }
});

// Score one plane per track (a specialist may bring a different plane for each track),
// averaging over the tracks the design was entered for.
async function score(planeFor, ids = ALL_TRACKS) {
  const results = await Promise.all(ids.map((id) => evaluate(planeFor(id), id)));
  const tracks = Object.fromEntries(ids.map((id, i) => [id, results[i]]));
  const values = Object.values(tracks).map((t) => t.score);
  return { tracks, compositeScore: +(values.reduce((a, b) => a + b, 0) / ids.length).toFixed(1) };
}

const entries = [], pending = [];
const add = (list, base, planeFor, ids) => {
  const row = { ...base };
  list.push(row);
  pending.push(score(planeFor, ids).then((r) => { Object.assign(row, r); log(row); }));
};
const log = (e) => console.log(`${e.compositeScore.toFixed(1).padStart(5)}  ${e.model} · ${e.entry?.name ?? "(invalid)"}`);

const recordFiles = fs.readdirSync(root + "bench/records").filter((f) => f.endsWith(".json")).sort();
for (const entry of baselines) {
  // A plane encoded from its published folds in bench/records replaces the baseline of the same name.
  if (recordFiles.some((f) => entry.name.toLowerCase().startsWith(f.replace(".json", "")))) continue;
  add(entries, { isReference: true, ok: true, model: entry.model, provider: "reference", mode: "baseline", entry, inRace: true }, () => entry);
}

let color = 0;
for (const [id, cal] of Object.entries(calibration.tracks)) {
  if (!cal.best.design) continue;
  const { entry } = compileSubmission(cal.best.design, { microns: TRACKS[id].options.microns, color: SEARCH_COLORS[color++ % SEARCH_COLORS.length] });
  entry.name = `Search best: ${TRACKS[id].label.split(" (")[0]}`;
  add(entries, { isReference: true, ok: true, model: "Search baseline", provider: "search", mode: `search-specialist-${id}`, searchTrack: id, entry, inRace: true }, () => entry);
}

// Real-world record designs, encoded from their published fold sequences (see each file's reasoning).
for (const file of recordFiles) {
  const design = read("bench/records/" + file);
  const planeFor = (id) => {
    const { ok, entry, error } = compileSubmission(design, { microns: TRACKS[id].options.microns, color: "#be123c" });
    if (!ok) throw Error(`${file}: ${error}`);
    return entry;
  };
  add(entries, { isReference: true, ok: true, model: "Real-world record", provider: "record", mode: "record-design", entry: planeFor("cruiser"), inRace: true }, planeFor);
}

// Current model results, already scored by the study (bench/make-leaderboard.mjs).
const board = read("bench/leaderboard.json");
if (board.simHash !== computeSimHash()) throw Error("bench/leaderboard.json is from another simulator version");
const models = board.models.map(({ printable, ...m }, i) => ({ ...m, mode: board.headline, inRace: m.ok && i < MODELS_IN_RACE }));
await Promise.all(pending);
await Promise.all(workers.map((w) => w.terminate()));
entries.push(...models);

const out = {
  version: SIM_VERSION, simHash: computeSimHash(), updatedAt: new Date().toISOString(),
  note: "Model rows are means over a study's sessions with written feedback; each shows its best plane. References and search designs are scored with the same simulator.",
  rounds: board.sessionsPerCondition, tracks: TRACKS, entries,
};
fs.writeFileSync(root + "bench/showcase.json", JSON.stringify(out) + "\n");
console.log("Wrote bench/showcase.json with", entries.length, "entries");
}
