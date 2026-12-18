// CLI wrapper: `node bench/cli-judge.js path/to/plane.json [--track all|core|cruiser|ceiling_cap|...]`
import fs from "node:fs";
import { judgeSubmission, CORE_TRACKS, ALL_TRACKS, TRACKS } from "./judge.js";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node bench/cli-judge.js <submission.json> [--track all|core|cruiser|wr_distance|hang_time|ceiling_cap|crosswind|tail_payload|humid_thin]");
  process.exit(1);
}
const trackIdx = process.argv.indexOf("--track");
const arg = trackIdx > 0 && process.argv[trackIdx + 1] ? process.argv[trackIdx + 1] : "all";
const tracks =
  arg === "all" ? ALL_TRACKS : arg === "core" ? CORE_TRACKS : arg.split(",").filter((t) => TRACKS[t]);

const raw = fs.readFileSync(file, "utf8");
const res = judgeSubmission(raw, { tracks });
console.log(res.feedback);
console.log("\nJSON:", JSON.stringify({ ok: res.ok, code: res.code, compositeScore: res.compositeScore, tracks: res.tracks }, null, 2));
