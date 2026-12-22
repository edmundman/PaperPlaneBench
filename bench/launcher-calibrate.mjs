// Map the launcher and set the score anchors in bench/launcher-calibration.json. No model calls.
// Dart: 20 points = the build guide's cruiser preset (12 deg, 11 m/s), 100 = the best setting found.
// Design: 20 points = the dart at its best setting, 100 = 1.1 x the best known plane at its best setting.
// Usage: node bench/launcher-calibrate.mjs [--check]   (--check prints without writing)
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { computeSimHash } from "./runner.js";
import { LAUNCHER_VERSION, LIMITS, classicDart, finalVolley, shoot, volley } from "./launcher.js";

if (!isMainThread) {
  parentPort.on("message", ({ kind, entry, settings }) => parentPort.postMessage(
    kind === "clean" ? Math.max(0, shoot(entry, settings).distance)
      : kind === "speed" ? shoot(entry, settings).exitSpeed
        : kind === "pick" ? volley(entry, settings, 12, 55001).meanDistance : finalVolley(entry, settings).meanDistance));
} else await main();

async function main() {
  const queue = [], idle = [];
  const workers = Array.from({ length: Math.max(1, Math.min(8, os.availableParallelism() - 3)) }, () => new Worker(new URL(import.meta.url)));
  const pump = () => { while (queue.length && idle.length) { const w = idle.pop(), t = queue.shift(); w.done = t.done; w.postMessage(t.task); } };
  for (const w of workers) {
    idle.push(w);
    w.on("error", (e) => { console.error(e); process.exit(1); });
    w.on("message", (r) => { idle.push(w); w.done(r); pump(); });
  }
  const run = (kind, entry, settings) => new Promise((done) => { queue.push({ task: { kind, entry, settings }, done }); pump(); });
  const range = ([lo, hi], step) => Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);

  // Scan a noise-free grid, re-fly the leaders with shot scatter, and report the winner on the final shots.
  async function tune(entry, angleStep, powerStep, keep) {
    const grid = range(LIMITS.angle, angleStep).flatMap((angle) => range(LIMITS.power, powerStep).map((power) => ({ angle, power })));
    const clean = await Promise.all(grid.map((s) => run("clean", entry, s)));
    let lead = grid.map((s, i) => ({ s, d: clean[i] })).sort((a, b) => b.d - a.d).slice(0, keep).map((x) => x.s);
    // Neighbours too: the best setting under scatter sits back from the edge of a cliff.
    lead = [...new Map(lead.flatMap((s) => [s, { ...s, power: Math.max(LIMITS.power[0], s.power - powerStep / 2) }]).map((s) => [`${s.angle},${s.power}`, s])).values()];
    const noisy = await Promise.all(lead.map((s) => run("pick", entry, s)));
    const best = lead[noisy.indexOf(Math.max(...noisy))];
    return { settings: best, distance: await run("final", entry, best), grid, clean };
  }
  const round = (x) => Math.round(x * 10) / 10;

  let preset = 10;
  while ((await run("speed", classicDart, { angle: 12, power: preset })) < 11) preset = round(preset + 0.5);
  const showcase = JSON.parse(fs.readFileSync(new URL("./showcase.json", import.meta.url), "utf8")).entries
    .filter((e) => e.ok && !e.archived && e.entry.name !== classicDart.name);
  const [dart, untuned, ...planes] = await Promise.all([
    tune(classicDart, 3, 2.5, 24), run("final", classicDart, { angle: 12, power: preset }),
    ...showcase.map(async (e) => ({ name: e.entry.name, ...(await tune(e.entry, 7.5, 5, 8)) })),
  ]);
  await Promise.all(workers.map((w) => w.terminate()));
  planes.sort((a, b) => b.distance - a.distance);
  const top = Math.max(planes[0].distance, dart.distance);
  const out = {
    version: LAUNCHER_VERSION, simHash: computeSimHash(),
    tasks: {
      dart: { anchors: [round(untuned), round(dart.distance)], preset: { angle: 12, power: preset, distance: round(untuned) }, best: { ...dart.settings, distance: round(dart.distance) } },
      design: { anchors: [round(dart.distance), round(top * 1.1)], planes: planes.map((p) => ({ name: p.name, ...p.settings, distance: round(p.distance) })) },
    },
    dartMap: { angles: range(LIMITS.angle, 3), powers: range(LIMITS.power, 2.5), cleanDistance: range(LIMITS.angle, 3).map((_, i) => dart.clean.slice(i * 23, (i + 1) * 23).map(round)) },
  };
  console.log(JSON.stringify(out.tasks, null, 1));
  if (!process.argv.includes("--check")) fs.writeFileSync(fileURLToPath(new URL("./launcher-calibration.json", import.meta.url)), JSON.stringify(out) + "\n");
}
