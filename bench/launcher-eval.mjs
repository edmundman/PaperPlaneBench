// Run, replay or baseline the launcher tasks (see bench/launcher.js).
//   node bench/launcher-eval.mjs --task dart --search climb --repeats 5          (no model calls)
//   node bench/launcher-eval.mjs --task dart --provider openai --model "$MODEL"   (paid API calls)
//   node bench/launcher-eval.mjs --replay runs/launcher/<file>.json
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { SIM_VERSION } from "./judge.js";
import { SAMPLING, apiKeyFor, computeSimHash, isTruncated, loadSystemPrompt, sendTurn } from "./runner.js";
import { rng } from "../sim/sheet.js";
import { DEFAULT_TESTS, LAUNCHER_VERSION, LIMITS, RIG, TASKS, launcherPrompt, runFinal, runTest } from "./launcher.js";

const calibrationFile = fileURLToPath(new URL("./launcher-calibration.json", import.meta.url));
export const anchorsFor = (task) => JSON.parse(fs.readFileSync(calibrationFile, "utf8")).tasks[task].anchors;
export const systemPrompt = (task) => launcherPrompt(task) + (TASKS[task].design ? loadSystemPrompt() : "");

// ask(messages) returns the model's reply. Each test volley is one turn, and one last turn commits.
export async function runSession({ task, tests = DEFAULT_TESTS, seed = 1, ask, anchors = anchorsFor(task) }) {
  if (!TASKS[task]) throw Error(`Unknown launcher task: ${task}`);
  if (![tests, seed].every((n) => Number.isSafeInteger(n) && n > 0)) throw Error("Invalid launcher settings");
  const messages = [{ role: "user", content: `You have ${tests} test volleys of 3 shots each, then you commit to a final answer. Send your settings for test 1 of ${tests}. Return ONLY the JSON object.` }];
  const history = [];
  for (let test = 1; test <= tests; test++) {
    const { text: reply, ...meta } = await ask(messages, history);
    const result = runTest(task, reply, seed, test);
    history.push({ test, reply, ...meta, ...result });
    const next = test < tests ? `Send your settings for test ${test + 1} of ${tests}.`
      : "No tests are left. Send your FINAL answer, which is scored on 16 new shots. It can repeat an earlier test or be new.";
    messages.push({ role: "assistant", content: reply }, { role: "user", content: `Test ${test} of ${tests}:\n${result.feedback}\n\n${next} Return ONLY the JSON object.` });
  }
  const { text: finalReply, ...finalMeta } = await ask(messages, history);
  return { task, tests, seed, history, finalReply, finalMeta, final: runFinal(task, finalReply, anchors) };
}

// Non-model baselines for the dart task, with the same budget. Both commit to their best test.
export function searcher(strategy, seed, tests) {
  const random = rng(seed + 500), clip = (x, [a, b]) => Math.round(Math.min(b, Math.max(a, x)) * 10) / 10;
  const gauss = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const at = (angle, power) => ({ text: JSON.stringify({ angle_deg: clip(angle, LIMITS.angle), power_pct: clip(power, LIMITS.power) }) });
  return async (_, history) => {
    const best = history.reduce((a, h) => (!a || h.meanDistance > a.meanDistance ? h : a), null);
    if (history.length === tests) return { text: best.reply };
    const [a, p] = [LIMITS.angle, LIMITS.power];
    if (strategy === "random") return at(a[0] + random() * (a[1] - a[0]), p[0] + random() * (p[1] - p[0]));
    if (strategy !== "climb") throw Error("Unknown launcher search");
    if (!best) return at((a[0] + a[1]) / 2, (p[0] + p[1]) / 2);
    return at(best.settings.angle + gauss() * 12, best.settings.power + gauss() * 9);
  };
}

export async function verify(run) {
  assert.equal(run.launcherVersion, LAUNCHER_VERSION);
  assert.equal(run.simHash, computeSimHash(), "simulator differs");
  assert.deepEqual(run.rig, RIG, "launcher constants differ");
  assert.equal(run.system, systemPrompt(run.task), "prompt differs");
  assert.deepEqual(run.anchors, anchorsFor(run.task), "anchors differ");
  for (const s of run.sessions) {
    const replies = [...s.history.map((h) => h.reply), s.finalReply];
    const again = await runSession({ ...s, anchors: run.anchors, ask: async () => ({ text: replies.shift() }) });
    assert.deepEqual(JSON.parse(JSON.stringify(again.final)), s.final);
    again.history.forEach((h, i) => assert.equal(h.feedback, s.history[i].feedback));
  }
}

export async function main(args) {
  const string = { type: "string" };
  const { values: v } = parseArgs({ args, options: { task: string, provider: string, model: string, "base-url": string,
    search: string, tests: string, repeats: string, seed: string, out: string, replay: string } });
  if (v.replay) {
    await verify(JSON.parse(fs.readFileSync(v.replay, "utf8")));
    console.log("Verified", v.replay);
    return;
  }
  const task = v.task ?? "dart", tests = Number(v.tests ?? DEFAULT_TESTS), repeats = Number(v.repeats ?? 1), seed = Number(v.seed ?? 1);
  if (!TASKS[task] || ![tests, repeats, seed].every((n) => Number.isSafeInteger(n) && n > 0) ||
      Boolean(v.search) === Boolean(v.provider && v.model) || (v.search && task !== "dart")) throw Error("Invalid launcher settings");
  const system = systemPrompt(task), apiKey = v.search ? null : apiKeyFor(v.provider), sessions = [];
  for (let i = 0; i < repeats; i++) {
    const ask = v.search ? searcher(v.search, seed + i, tests) : async (messages) => {
      const r = await sendTurn({ provider: v.provider, model: v.model, system, messages, baseUrl: v["base-url"], apiKey, maxOutputTokens: SAMPLING.maxOutputTokens });
      return { ...r, truncated: isTruncated(r.stopReason) };
    };
    const s = await runSession({ task, tests, seed: seed + i, ask });
    sessions.push(s);
    console.log(`${v.search ?? v.model} seed ${seed + i}: ${s.final.ok ? `${s.final.settings.angle} deg, ${s.final.settings.power}%` : s.final.code} -> ${s.final.meanDistance} m, score ${s.final.score}`);
  }
  if (v.out) {
    fs.mkdirSync(v.out, { recursive: true });
    const file = path.join(v.out, randomUUID() + ".json");
    fs.writeFileSync(file, JSON.stringify({ launcherVersion: LAUNCHER_VERSION, simVersion: SIM_VERSION, simHash: computeSimHash(), rig: RIG,
      created: new Date().toISOString(), task, model: v.model ?? `${v.search}-search`, provider: v.provider ?? "search", anchors: anchorsFor(task), system, sessions }, null, 2), { flag: "wx", mode: 0o600 });
    console.log("Saved", file);
  }
  return sessions;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
