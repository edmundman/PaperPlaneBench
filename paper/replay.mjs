// Read-only check of stored, compiled designs. No provider calls or new submissions.
import { readFileSync } from "node:fs";
import { evaluateTrack } from "../bench/judge.js";
import { computeSimHash, loadSystemPrompt } from "../bench/runner.js";

const data = JSON.parse(readFileSync(new URL("../bench/results.json", import.meta.url)));
const current = computeSimHash();
console.log({ archived: data.simHash, current, samePrompt: data.prompt === loadSystemPrompt() });
let checked = 0, changed = 0, rawChanged = 0, skipped = 0;
for (const row of data.entries) {
  if (!row.ok) { skipped++; continue; }
  const deltas = [];
  for (const [id, old] of Object.entries(row.tracks)) {
    const design = row.specialistPlanes ? row.specialistPlanes[id] : row.entry;
    const now = evaluateTrack(design, id);
    const field = { dist: "meanDist", dur: "meanDur", effectiveDist: "meanEffDist" }[now.metric];
    checked++;
    if (old[field] !== now[field]) rawChanged++;
    if (old.score !== now.score) changed++;
    if (old[field] !== now[field] || old.score !== now.score)
      deltas.push(`${id} ${field} ${old[field]} -> ${now[field]}, score ${old.score} -> ${now.score}`);
  }
  console.log(row.model, row.mode, row.entry.name, deltas.join(" | ") || "matched");
}
console.log({ checked, changed, rawChanged, skipped });
if (current !== data.simHash || changed || rawChanged) process.exitCode = 1;
