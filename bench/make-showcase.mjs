// Build bench/showcase.json for the site and 3D arena from the current simulator. No model calls.
// It contains the reference planes, the best designs found by bench/calibrate.mjs, and the
// archived model designs from bench/results.json flown again. The archived designs came from an
// older prompt, budget and simulator, so their scores here are illustrations, not v4 results.
// Usage: node bench/make-showcase.mjs
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { ALL_TRACKS, TRACKS, SIM_VERSION, evaluateTrack } from "./judge.js";
import { compileSubmission } from "./schema.js";
import { computeSimHash } from "./runner.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (f) => JSON.parse(fs.readFileSync(root + f, "utf8"));
const baselines = read("sim/baselines.json"), calibration = read("bench/calibration.json"), archive = read("bench/results.json");
const SEARCH_COLORS = ["#0891b2", "#7c3aed", "#ca8a04", "#db2777", "#16a34a", "#ea580c", "#475569"];
const ARCHIVED_IN_RACE = 3;

// Score one plane per track (a specialist may bring a different plane for each track),
// averaging over the tracks the design was entered for.
function score(planeFor, ids = ALL_TRACKS) {
  const tracks = {};
  for (const id of ids) tracks[id] = evaluateTrack(planeFor(id), id);
  const values = Object.values(tracks).map((t) => t.score);
  return { tracks, compositeScore: +(values.reduce((a, b) => a + b, 0) / ids.length).toFixed(1) };
}

const strip = ({ trials, samplePath, ...rest }) => rest;
const entries = [];
const log = (e) => console.log(`${e.compositeScore.toFixed(1).padStart(5)}  ${e.model} · ${e.entry?.name ?? "(invalid)"}`);

for (const entry of baselines) {
  const row = { isReference: true, ok: true, model: entry.model, provider: "reference", mode: "baseline", entry, ...score(() => entry), inRace: true };
  entries.push(row);
  log(row);
}

let color = 0;
for (const [id, cal] of Object.entries(calibration.tracks)) {
  if (!cal.best.design) continue;
  const { entry } = compileSubmission(cal.best.design, { microns: TRACKS[id].options.microns, color: SEARCH_COLORS[color++ % SEARCH_COLORS.length] });
  entry.name = `Search best: ${TRACKS[id].label.split(" (")[0]}`;
  const row = { isReference: true, ok: true, model: "Search baseline", provider: "search", mode: `search-specialist-${id}`, searchTrack: id, entry, ...score(() => entry), inRace: true };
  entries.push(row);
  log(row);
}

// Real-world record designs, encoded from their published fold sequences (see each file's reasoning).
for (const file of fs.readdirSync(root + "bench/records").filter((f) => f.endsWith(".json")).sort()) {
  const design = read("bench/records/" + file);
  const planeFor = (id) => {
    const { ok, entry, error } = compileSubmission(design, { microns: TRACKS[id].options.microns, color: "#be123c" });
    if (!ok) throw Error(`${file}: ${error}`);
    return entry;
  };
  const row = { isReference: true, ok: true, model: "Real-world record", provider: "record", mode: "record-design", entry: planeFor("cruiser"), ...score(planeFor), inRace: true };
  entries.push(row);
  log(row);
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
  const row = { ...base, ok: true, entry: rec.entry, ...(planes ? { specialistPlanes: planes } : {}), ...score((id) => (planes ? planes[id] : rec.entry), Object.keys(rec.tracks)) };
  archived.push(row);
  log(row);
}
archived.sort((a, b) => b.compositeScore - a.compositeScore);
archived.forEach((row, i) => (row.inRace = row.ok && i < ARCHIVED_IN_RACE));
entries.push(...archived);

for (const row of entries) for (const id of Object.keys(row.tracks)) row.tracks[id] = strip(row.tracks[id]);
const out = {
  version: SIM_VERSION, simHash: computeSimHash(), updatedAt: new Date().toISOString(),
  note: "Showcase only. References and search designs are scored with the current simulator. Archived model designs come from pre-v4 experiments and are flown again for illustration; they are not v4 benchmark results.",
  tracks: TRACKS, entries,
};
fs.writeFileSync(root + "bench/showcase.json", JSON.stringify(out) + "\n");
console.log("Wrote bench/showcase.json with", entries.length, "entries");
