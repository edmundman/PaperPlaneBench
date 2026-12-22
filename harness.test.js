import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { judgeSubmission, evaluateTrack, TRACKS } from "./bench/judge.js";
import { paper, AERO } from "./sim/paper.js";
import { fly } from "./sim/panelFlight.js";
import { compileSubmission } from "./bench/schema.js";
import { postDroppingRejected, loadSystemPrompt, runIterativeEval, SAMPLING } from "./bench/runner.js";
import { main } from "./bench/experiments.mjs";
import { runMatrix } from "./bench/run-paper-matrix.mjs";
import { summarize } from "./bench/summarize.mjs";
import { verify } from "./bench/replay.mjs";
import { parseToolArguments, textSubmission } from "./bench/agent.js";
import sample from "./bench/submissions/sample-swept-needle.json" with { type: "json" };

function withKeys(t) {
  const saved = {};
  for (const k of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY"]) {
    saved[k] = process.env[k];
    process.env[k] = "fixture";
  }
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  });
}

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "paperbench-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  return dir;
}

test("every provider gets the same temperature and output cap, and truncation is recorded", async t => {
  withKeys(t);
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, req) => {
    const body = JSON.parse(req.body);
    requests.push({ url, headers: req.headers, body });
    if (url.includes("anthropic") && body.temperature !== undefined)
      return new Response("temperature is not supported for this model", { status: 400 });
    if (url.includes("anthropic")) return Response.json({ content: [{ type: "text", text: "{" }], stop_reason: "max_tokens" });
    if (url.includes("googleapis")) return Response.json({ candidates: [{ content: { parts: [{ text: "{" }] }, finishReason: "MAX_TOKENS" }] });
    return Response.json({ choices: [{ message: { content: "{" }, finish_reason: "length" }] });
  });
  const tracks = ["ceiling_cap"];
  for (const provider of ["openai", "anthropic", "gemini"]) {
    const row = await runIterativeEval({ provider, model: "fixture", tracks });
    assert.equal(row.truncatedTurns, 1, provider);
    assert.equal(row.history[0].truncated, true);
  }
  const [openai, anthropicRejected, anthropic, gemini] = requests;
  assert.equal(openai.body.temperature, SAMPLING.temperature);
  assert.equal(openai.body.max_completion_tokens, SAMPLING.maxOutputTokens);
  assert.equal(anthropicRejected.body.temperature, SAMPLING.temperature);
  assert.equal(anthropic.body.temperature, undefined);
  assert.equal(anthropic.body.max_tokens, SAMPLING.maxOutputTokens);
  assert.equal(gemini.body.generationConfig.temperature, SAMPLING.temperature);
  assert.equal(gemini.body.generationConfig.maxOutputTokens, SAMPLING.maxOutputTokens);
  assert.ok(!gemini.url.includes("key="));
  assert.equal(gemini.headers["x-goog-api-key"], "fixture");
});

test("malformed tool arguments score as invalid and only a parseable design ends a session", async t => {
  withKeys(t);
  assert.equal(parseToolArguments('{"design": {').malformed, true);
  assert.equal(textSubmission("I will try a {wider} wing next"), false);
  assert.equal(textSubmission(JSON.stringify(sample)), true);
  const replies = [
    [{ type: "function_call", call_id: "a", name: "simulate_plane", arguments: '{"design": {"folds": [' }],
    [{ type: "message", content: [{ text: "Next I will try a {wider} wing." }] }],
    [{ type: "message", content: [{ text: "```json\n" + JSON.stringify(sample) + "\n```" }] }],
  ];
  let step = 0;
  t.mock.method(globalThis, "fetch", async () => Response.json({ output: replies[step++], status: "completed" }));
  const out = tempDir(t);
  const [file] = await main(["--provider", "openai", "--model", "fixture", "--out", out, "--tracks", "ceiling_cap",
    "--agentic", "--max-tools", "5"]);
  const run = JSON.parse(fs.readFileSync(file));
  const row = run.entries[0];
  assert.equal(run.config.incomplete, undefined);
  assert.equal(row.trace.length, 3);
  assert.equal(row.trace[0].tools[0].result.ok, false);
  assert.equal(row.selection, "raw-text");
  assert.equal(row.ok, true);
  verify(run);
});

test("the matrix continues after an API failure and resumes only the missing session", async t => {
  withKeys(t);
  const out = tempDir(t);
  let calls = 0, failAt = 7; // first call of the text arm in block 1
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === failAt) return new Response("forbidden", { status: 403 });
    return Response.json({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }] });
  });
  const args = ["--provider", "openai", "--model", "fixture", "--repeats", "1", "--out", out, "--tracks", "ceiling_cap"];
  const first = await runMatrix(args);
  assert.deepEqual(first.failures.map(f => f.condition), ["text"]);
  assert.equal(calls, 12); // 1 zero-shot + 5 independent + 1 failed text + 5 vision
  calls = 0; failAt = -1;
  const second = await runMatrix([...args, "--group", first.group]);
  assert.equal(second.failures.length, 0);
  assert.equal(calls, 5);
  const runs = fs.readdirSync(out).map(f => JSON.parse(fs.readFileSync(path.join(out, f))));
  const report = summarize(runs).find(r => r.conditions.text); // zero-shot has its own budget group
  assert.equal(report.conditions.text.incomplete, 0);
  assert.equal(report.conditions.text.infrastructureFailures, 1);
  assert.equal(report.differences["text minus independent"].missingPairs, 0);
  assert.throws(() => summarize([...runs, runs.find(r => r.config.condition === "text" && !r.config.incomplete)]), /Duplicate/);
});

test("transient API errors are retried, exhausted quotas are not", async t => {
  t.mock.method(globalThis, "setTimeout", (fn) => { queueMicrotask(fn); });
  const replies = [new Response("overloaded", { status: 529 }), new Response("slow down", { status: 429 }), Response.json({ done: true })];
  let calls = 0;
  const { data } = await postDroppingRejected("API", {}, async () => replies[calls++]);
  assert.equal(data.done, true);
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(postDroppingRejected("API", {}, async () => { calls++; return new Response("insufficient_quota", { status: 429 }); }), /429/);
  assert.equal(calls, 1);
});

test("raw feedback omits heuristic advice but keeps measurements and flags", () => {
  const tracks = ["cruiser"];
  const advice = judgeSubmission(sample, { tracks, quick: true });
  const raw = judgeSubmission(sample, { tracks, quick: true, advice: false });
  assert.deepEqual(raw.tracks, advice.tracks);
  assert.ok(advice.feedback.includes(advice.tracks.cruiser.diagnostics[0]));
  assert.ok(!raw.feedback.includes(advice.tracks.cruiser.diagnostics[0]));
  assert.ok(raw.feedback.includes("CG-area offset"));
});

test("perturbed copies keep flying when coincident creases split into slivers", () => {
  const horizon = JSON.parse(fs.readFileSync("./sim/baselines.json"))[1];
  const result = evaluateTrack(horizon, "cruiser");
  assert.equal(result.failedBuilds, 0);
  assert.ok(result.trials.every(tr => !tr.error));
  // Every perturbed copy flies a real glide, not a crash at the hand.
  assert.ok(result.trials.every(tr => tr.dist > 3), result.trials.map(tr => tr.dist).join(" "));
});

test("stall flags are off where a steep climb is expected", () => {
  const { entry } = compileSubmission(sample);
  assert.ok(!evaluateTrack(entry, "wr_distance", { quick: true }).failures.includes("STALLED"));
});

test("search baselines and the no-example prompt replay exactly", async t => {
  const prompt = loadSystemPrompt({ example: false });
  assert.ok(!prompt.includes("## Example JSON") && prompt.includes("## Fold Primitives"));
  const out = tempDir(t);
  for (const search of ["random", "local"]) {
    const [file] = await main(["--search", search, "--turns", "2", "--seed", "3", "--out", out, "--tracks", "ceiling_cap"]);
    const run = JSON.parse(fs.readFileSync(file));
    assert.equal(run.entries[0].history.length, 2);
    assert.equal(run.config.condition, `${search}-search`);
    verify(run);
    run.entries[0].history[1].reply = run.entries[0].history[0].reply;
    assert.throws(() => verify(run));
  }
  await assert.rejects(main(["--search", "random", "--provider", "openai", "--out", out]), /Invalid protocol/);
});

const flight = (design, track, throwSpec, extra = {}) => {
  const t = TRACKS[track], sheet = paper(design, t.options);
  return fly(sheet.b, { sheet, dt: 0.001, ceilingM: t.ceilingM, ...t.flight, ...throwSpec, ...extra }).at(-1);
};
const { entry: needle } = compileSubmission(sample);

test("tracks share one aerodynamic calibration", () => {
  for (const t of Object.values(TRACKS)) for (const k of Object.keys(AERO)) assert.ok(!(k in t.options), t.id + " sets " + k);
});

test("symmetric planes fly mirror-image paths in calm air and mirrored winds", () => {
  const throwSpec = { speed: 12, angle: 10 };
  assert.ok(Math.abs(flight(needle, "crosswind", { ...throwSpec, wind: 0 }).pos[1]) < 1e-9);
  const left = flight(needle, "crosswind", { ...throwSpec, wind: -2.5 }), right = flight(needle, "crosswind", { ...throwSpec, wind: 2.5 });
  assert.ok(Math.abs(left.pos[1] + right.pos[1]) < 1e-9);
  assert.ok(Math.abs(left.pos[0] - right.pos[0]) < 1e-9);
});

test("the 1 ms benchmark step is within 2% of a converged trajectory", () => {
  const coarse = flight(needle, "cruiser", { speed: 11, angle: 12 }).pos[0];
  const fine = flight(needle, "cruiser", { speed: 11, angle: 12 }, { dt: 0.000125 }).pos[0];
  assert.ok(Math.abs(coarse - fine) / fine < 0.02, `${coarse} vs ${fine}`);
});

test("flight distance changes smoothly with sub-micron fold changes", () => {
  const horizon = JSON.parse(fs.readFileSync("./sim/baselines.json"))[1];
  const nudged = nm => ({ ...horizon, actions: horizon.actions.map((a, i) => i === 0 ? { ...a, offset: a.offset + nm * 1e-9 } : a) });
  const d = nm => flight(nudged(nm), "cruiser", { speed: 11, angle: 12 }).pos[0];
  assert.ok(Math.abs(d(100) - d(10)) < 0.01);
});

test("added air mass is symmetric, positive and a sizable fraction of the sheet mass", () => {
  const sheet = paper(needle, TRACKS.cruiser.options);
  const A = sheet.added;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) assert.ok(Math.abs(A[i][j] - A[j][i]) < 1e-15);
  assert.ok(A[2][2] > 0.1 * sheet.b.mass && A[2][2] < sheet.b.mass);
});

test("judge anchors match the stored calibration", () => {
  const { tracks } = JSON.parse(fs.readFileSync("./bench/calibration.json"));
  for (const [id, { anchors }] of Object.entries(tracks))
    assert.deepEqual([TRACKS[id].dartRef, TRACKS[id].champRef], anchors, id);
});
