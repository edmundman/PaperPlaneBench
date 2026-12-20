// Summarize saved model sessions only. Never pool different tasks, protocols or budgets.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { rng } from "../sim/sheet.js";

const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
function estimate(scores) {
  const result = { n: scores.length, mean: mean(scores), ci95: null };
  if (scores.length < 2) return result;
  const random = rng(20261220);
  const draws = Array.from({ length: 10000 }, () =>
    mean(scores.map(() => scores[Math.floor(random() * scores.length)])));
  draws.sort((a, b) => a - b);
  result.ci95 = [draws[249], draws[9749]];
  return result;
}

export function summarize(runs) {
  const groups = new Map();
  for (const run of runs) {
    const { config: c } = run;
    if (!c.group || !c.condition) throw Error("Expected a v4 model session");
    const key = JSON.stringify([c.group, c.task, c.provider, c.model, c.tracks, c.budget, c.endpointOrigin,
      c.example, c.feedback, c.sampling]);
    if (!groups.has(key)) groups.set(key, new Map());
    const group = groups.get(key);
    if (!group.has(c.condition)) group.set(c.condition, { sessions: new Map(), failures: 0 });
    const arm = group.get(c.condition);
    if (!c.incomplete && (run.entries.length !== 1 || !Number.isFinite(run.entries[0].compositeScore)))
      throw Error("Malformed session");
    // An infrastructure failure may be retried. Two scored sessions in one slot are never allowed.
    if (c.incomplete) {
      arm.failures++;
      if (!arm.sessions.has(c.replicate)) arm.sessions.set(c.replicate, null);
    } else {
      if (arm.sessions.get(c.replicate)) throw Error("Duplicate session");
      arm.sessions.set(c.replicate, run.entries[0]);
    }
  }
  const report = [];
  for (const [key, arms] of groups) {
    const [group, task, provider, model, tracks, budget, endpointOrigin] = JSON.parse(key);
    const conditions = {}, differences = {};
    for (const [name, { sessions, failures }] of arms) {
      const rows = [...sessions].sort(([a],[b]) => a-b).map(([,row]) => row).filter(Boolean);
      const valid = rows.filter(row => row.ok);
      conditions[name] = {
        ...estimate(rows.map(row => row.compositeScore)),
        incomplete: sessions.size - rows.length,
        infrastructureFailures: failures,
        valid: valid.length,
        validMean: mean(valid.map(row => row.compositeScore)),
        truncated: rows.reduce((sum, row) => sum + (row.truncatedTurns ?? row.truncatedSteps ?? 0), 0),
      };
    }
    for (const [a,b] of [["vision","text"],["text","independent"],["vision","independent"]]) {
      if (!arms.has(a) || !arms.has(b)) continue;
      const A = arms.get(a).sessions, B = arms.get(b).sessions;
      const blocks = [...new Set([...A.keys(), ...B.keys()])].sort((i, j) => i - j);
      const complete = blocks.filter(i => A.get(i) && B.get(i));
      differences[a + " minus " + b] = {
        ...estimate(complete.map(i => A.get(i).compositeScore - B.get(i).compositeScore)),
        missingPairs: blocks.length - complete.length,
      };
    }
    report.push({ group, task, provider, model, tracks, budget, endpointOrigin, conditions, differences });
  }
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw Error("Pass saved model session JSON files");
  const runs = process.argv.slice(2).map(file => JSON.parse(fs.readFileSync(file)));
  const signatures = runs.map(r => JSON.stringify([r.version, r.simHash, r.hashes, r.runtime]));
  if (new Set(signatures).size !== 1) throw Error("Mixed protocols or runtime environments");
  console.log(JSON.stringify(summarize(runs), null, 2));
}
