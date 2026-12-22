import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { classicDart, exitSpeed, finalVolley, parseReply, runTest, scoreLauncher, shoot } from "./bench/launcher.js";
import { runSession, searcher, systemPrompt, verify } from "./bench/launcher-eval.mjs";
import { LAUNCHER_VERSION, RIG } from "./bench/launcher.js";
import { computeSimHash } from "./bench/runner.js";

const calibration = JSON.parse(fs.readFileSync("./bench/launcher-calibration.json"));
const plane = { mass: 0.005, length: 0.3, keel: 0.026, noseKeel: 0 };

test("launcher exit speed rises with power until the keel grip limits it", () => {
  const speeds = [15, 25, 35, 45].map((power) => exitSpeed({ ...plane, power }).speed);
  assert.ok(speeds.every((v, i) => !i || v > speeds[i - 1] + 1), speeds.join(" "));
  const top = exitSpeed({ ...plane, power: 65 }).speed;
  assert.ok(top < exitSpeed({ ...plane, power: 65, noseKeel: 0.026 }).speed, "a full-depth keel grips for longer");
  assert.ok(exitSpeed({ ...plane, power: 65, keel: 0.012 }).speed < top, "a shallow keel grips less");
  // Never faster than the slipping wheel rim.
  const r = exitSpeed({ ...plane, power: 30 });
  assert.ok(r.speed <= r.wheelSpeed * (1 - RIG.slip) + 1e-6);
});

test("the dart has a power cliff that the tuning task depends on", () => {
  const at = (power) => shoot(classicDart, { angle: 12, power }).distance;
  assert.ok(at(32.5) > at(20) + 4 && at(32.5) > at(40) + 3);
});

test("launcher replies are validated and test volleys repeat exactly", () => {
  for (const bad of ["no json", "{}", '{"angle_deg":"12","power_pct":30}', '{"angle_deg":12,"power_pct":90}', '{"angle_deg":-1,"power_pct":30}'])
    assert.equal(parseReply("dart", bad).ok, false, bad);
  assert.equal(parseReply("design", '{"launcher":{"angle_deg":12,"power_pct":30}}').code, "EMPTY_FOLDS");
  const reply = '{"angle_deg":12,"power_pct":30}';
  assert.deepEqual(runTest("dart", reply, 1, 2), runTest("dart", reply, 1, 2));
  assert.notDeepEqual(runTest("dart", reply, 1, 2).shots, runTest("dart", reply, 2, 2).shots);
});

test("launcher sessions replay exactly, in both tasks", async () => {
  const sample = JSON.parse(fs.readFileSync("./bench/submissions/sample-swept-needle.json"));
  const design = JSON.stringify({ ...sample, launcher: { angle_deg: 15, power_pct: 40 } });
  for (const [task, ask] of [["dart", searcher("climb", 1, 2)], ["design", async () => ({ text: design })]]) {
    const session = await runSession({ task, tests: 2, seed: 1, ask });
    assert.ok(session.final.ok && session.final.shots.length === 16);
    const run = JSON.parse(JSON.stringify({ launcherVersion: LAUNCHER_VERSION, simHash: computeSimHash(), rig: RIG, task,
      anchors: calibration.tasks[task].anchors, system: systemPrompt(task), sessions: [session] }));
    await verify(run);
    run.sessions[0].final.meanDistance += 1;
    await assert.rejects(verify(run));
  }
});

test("launcher anchors belong to this simulator", () => {
  assert.equal(calibration.simHash, computeSimHash(), "rerun node bench/launcher-calibrate.mjs");
  const { anchors, best } = calibration.tasks.dart;
  assert.equal(Math.round(finalVolley(classicDart, best).meanDistance * 10) / 10, anchors[1]);
  assert.equal(scoreLauncher(anchors[1], anchors), 100);
  assert.equal(scoreLauncher(anchors[0], anchors), 20);
  assert.equal(scoreLauncher(-3, anchors), 0);
});
