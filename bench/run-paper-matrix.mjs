// Run one model at a time. Rotate condition order across replicate blocks.
// A failed session is saved as incomplete and the matrix continues. Pass --group with the same
// --out folder to resume: complete sessions are skipped and only missing ones are run again.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { main } from "./experiments.mjs";
import { ALL_TRACKS, CORE_TRACKS } from "./judge.js";

const ARMS = [
  { condition: "zero-shot", args: [] },
  { condition: "independent", args: ["--turns", "5", "--independent"] },
  { condition: "text", args: ["--turns", "5"] },
  { condition: "vision", args: ["--turns", "5", "--vision"] },
];
const root = fileURLToPath(new URL("../", import.meta.url));

function completedSessions(folder, group, identity) {
  const done = new Set();
  if (!fs.existsSync(folder)) return done;
  for (const file of fs.readdirSync(folder).filter(f => f.endsWith(".json"))) {
    const { config: c } = JSON.parse(fs.readFileSync(path.join(folder, file)));
    if (c?.group !== group) continue;
    const found = JSON.stringify([c.provider, c.model, c.example, c.feedback, c.requestedTracks.join(",")]);
    if (found !== identity) throw Error(`Group ${group} in ${file} has different settings: ${found}`);
    if (!c.incomplete) done.add(`${c.replicate}:${c.condition}`);
  }
  return done;
}

export async function runMatrix(args) {
  const string = { type: "string" }, flag = { type: "boolean" };
  const { values } = parseArgs({ args, options: {
    provider: string, model: string, repeats: string, out: string, tracks: string, "base-url": string,
    group: string, feedback: string, "no-example": flag, "max-output-tokens": string,
  } });
  const repeats = Number(values.repeats);
  if (!Number.isSafeInteger(repeats) || repeats < 1) throw Error("Set --repeats to the planned number of sessions per condition");
  const shared = Object.entries(values).filter(([key]) => !["repeats", "group"].includes(key))
    .flatMap(([key, val]) => val === true ? ["--" + key] : ["--" + key, val]);
  const group = values.group ?? randomUUID();
  const folder = path.resolve(values.out ?? path.join(root, "runs"));
  // Must match the config written by experiments.mjs for this group.
  const t = values.tracks;
  const requested = !t || t === "all" ? ALL_TRACKS : t === "core" ? CORE_TRACKS : t.split(",");
  const identity = JSON.stringify([values.provider, values.model, !values["no-example"], values.feedback ?? "advice", requested.join(",")]);
  const done = completedSessions(folder, group, identity);
  console.log(`Group ${group}: ${done.size} complete sessions found`);
  const failures = [];
  for (let i = 0; i < repeats; i++) {
    for (let j = 0; j < ARMS.length; j++) {
      const arm = ARMS[(i + j) % ARMS.length];
      if (done.has(`${i + 1}:${arm.condition}`)) continue;
      try {
        await main([...shared, ...arm.args], { group, replicate: i + 1 });
      } catch (error) {
        failures.push({ replicate: i + 1, condition: arm.condition, error: error.message });
        console.error(`Incomplete: block ${i + 1} ${arm.condition}: ${error.message}`);
      }
    }
  }
  if (failures.length)
    console.error(`${failures.length} sessions incomplete. Resume with --group ${group} --out ${folder}`);
  return { group, failures };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { failures } = await runMatrix(process.argv.slice(2));
  if (failures.length) process.exitCode = 1;
}
