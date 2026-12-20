// Fast stdin/stdout JSON bridge so UK AISI `inspect_ai` (Python) uses the EXACT
// deterministic Node origami validator & realistic flexible-paper physics solver.
//
// Usage:
//   echo '{"cmd":"judge","tracks":["cruiser"],"quick":false,"design":{...}}' | node bench/inspect-bridge.mjs
//   echo '{"cmd":"inspect","design":{...}}' | node bench/inspect-bridge.mjs
//   echo '{"cmd":"prompt"}' | node bench/inspect-bridge.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspectGeometry } from "./schema.js";
import { judgeSubmission, CORE_TRACKS, ALL_TRACKS, TRACKS, stockFor } from "./judge.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const req = JSON.parse(raw.trim() || "{}");

if (req.cmd === "prompt") {
  const prompt = fs.readFileSync(path.join(__dirname, "prompt.md"), "utf8");
  process.stdout.write(JSON.stringify({ ok: true, prompt, tracks: TRACKS }));
} else if (req.cmd === "inspect") {
  const out = inspectGeometry(req.design, { microns: stockFor(req.tracks ?? CORE_TRACKS) });
  process.stdout.write(JSON.stringify(out));
} else if (req.cmd === "judge") {
  const tracks =
    req.tracks === "all"
      ? ALL_TRACKS
      : req.tracks === "core" || !req.tracks
        ? CORE_TRACKS
        : Array.isArray(req.tracks)
          ? req.tracks
          : String(req.tracks).split(",");
  const res = judgeSubmission(req.design, {
    tracks,
    quick: Boolean(req.quick),
    meta: { model: req.model || "inspect_ai" },
  });
  process.stdout.write(JSON.stringify(res));
} else {
  process.stdout.write(JSON.stringify({ ok: false, error: `Unknown cmd: ${req.cmd}` }));
}
