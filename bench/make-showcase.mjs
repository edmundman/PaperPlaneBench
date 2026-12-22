// Build bench/showcase.json for the site and 3D arena from the current simulator. No model calls.
// It contains the reference planes, the best designs found by bench/calibrate.mjs, and the
// archived model designs from bench/results.json flown again. The archived designs came from an
// older prompt, budget and simulator, so their scores here are illustrations, not v4 results.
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
const baselines = read("sim/baselines.json"), calibration = read("bench/calibration.json"), archive = read("bench/results.json");
const SEARCH_COLORS = ["#0891b2", "#7c3aed", "#ca8a04", "#db2777", "#16a34a", "#ea580c", "#475569"];
const ARCHIVED_IN_RACE = 3;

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

const archived = [];
for (const rec of archive.entries) {
  if (rec.isReference) continue;
  const base = { archived: true, archivedComposite: rec.compositeScore, model: rec.model, provider: rec.provider, mode: rec.mode, validRate: rec.validRate };
  if (!rec.ok || !rec.entry) {
    archived.push({ ...base, ok: false, code: rec.code, entry: rec.entry, tracks: {}, compositeScore: 0 });
    continue;
  }
  const planes = rec.specialistPlanes;
  add(archived, { ...base, ok: true, entry: rec.entry, ...(planes ? { specialistPlanes: planes } : {}) }, (id) => (planes ? planes[id] : rec.entry), Object.keys(rec.tracks));
}
await Promise.all(pending);
await Promise.all(workers.map((w) => w.terminate()));
archived.sort((a, b) => b.compositeScore - a.compositeScore);
archived.forEach((row, i) => (row.inRace = row.ok && i < ARCHIVED_IN_RACE));
entries.push(...archived);

const out = {
  version: SIM_VERSION, simHash: computeSimHash(), updatedAt: new Date().toISOString(),
  note: "Showcase only. References and search designs are scored with the current simulator. Archived model designs come from pre-v4 experiments and are flown again for illustration; they are not v4 benchmark results.",
  tracks: TRACKS, entries,
};
fs.writeFileSync(root + "bench/showcase.json", JSON.stringify(out) + "\n");
console.log("Wrote bench/showcase.json with", entries.length, "entries");
}
