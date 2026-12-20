// Local sensitivity checks. Changes to track settings last only for each probe.
import { readFileSync } from "node:fs";
import { evaluateTrack, judgeSubmission, TRACKS } from "../bench/judge.js";
import { loadSystemPrompt } from "../bench/runner.js";

const { entries } = JSON.parse(readFileSync(new URL("../bench/results.json", import.meta.url)));
const apex = entries.find(r => r.entry?.name.startsWith("Apex-100")).entry;
const wr = TRACKS.wr_distance;
const original = wr.throws;
const pairs = [];
for (let i = 0; i < original.length; i += 2) pairs.push(original.slice(i, i + 2));
const before = evaluateTrack(apex, wr.id);
try {
  // Preserve even/odd selection for perturbed copies.
  wr.throws = pairs.reverse().flat();
  const after = evaluateTrack(apex, wr.id);
  console.log("WR pair order (m)", before.meanDist, after.meanDist);
} finally {
  wr.throws = original;
}

const tail = TRACKS.tail_payload;
const offset = tail.payload.xBodyM;
try {
  for (const x of [offset, -offset]) {
    tail.payload.xBodyM = x;
    const { cgAreaOffsetMm, meanDist } = evaluateTrack(apex, tail.id, { quick: true });
    console.log({ x, cgAreaOffsetMm, meanDist });
  }
} finally {
  tail.payload.xBodyM = offset;
}

const example = loadSystemPrompt().split("```json")[1].split("```")[0];
const result = judgeSubmission(example, { tracks: Object.keys(TRACKS) });
console.log("Prompt example, seven tracks", result.compositeScore, result.code ?? "valid");
