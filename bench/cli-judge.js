// CLI wrapper: `node benchmark/cli-judge.js path/to/plane.json [--track cruiser]`
import fs from "fs";
import { judgeSubmission } from "./judge.js";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node benchmark/cli-judge.js <submission.json> [--track cruiser|wr_distance|hang_time]");
  process.exit(1);
}
const trackIdx = process.argv.indexOf("--track");
const tracks =
  trackIdx > 0 && process.argv[trackIdx + 1]
    ? [process.argv[trackIdx + 1]]
    : ["cruiser", "wr_distance", "hang_time"];
const raw = fs.readFileSync(file, "utf8");
const res = judgeSubmission(raw, { tracks });
console.log(res.feedback);
console.log("\nJSON:", JSON.stringify({ ok: res.ok, code: res.code, compositeScore: res.compositeScore, tracks: res.tracks }, null, 2));
