// Simulated dual-wheel launcher (hardware/) feeding the flight simulator, and the two launcher tasks.
// Lives outside sim/ and judge.js, so it does not change the v4 track scores or their hash.
import { paper } from "../sim/paper.js";
import { fly } from "../sim/panelFlight.js";
import { rng } from "../sim/sheet.js";
import baselines from "../sim/baselines.json" with { type: "json" };
import { compileSubmission, extractJson } from "./schema.js";

export const LAUNCHER_VERSION = "launcher-v1";
export const LIMITS = { angle: [0, 75], power: [10, 65] };

// Geometry comes from hardware/launcher.py. Motor: RS-550, 12 V, 22,000 RPM no-load (listing).
// Values marked "assumed" are typical figures that the listing or CAD does not give. Measure them
// on the real rig: exit speed against dial setting replaces most of them.
export const RIG = {
  volts: 12, noLoadRpm: 22000,
  stallAmps: 85, noLoadAmps: 1.5, // assumed, typical RS-550
  wheelR: 0.0275,
  inertia: 2.5e-5, // assumed, kg m^2 per rotor, hub and foam wheel
  windage: 5e-9, // assumed, N m s^2: wheel air drag
  slip: 0.15, // the build guide's 15-20% foam slip
  pinchN: 8, friction: 0.6, // assumed: foam squeeze per wheel and foam-on-paper friction
  gripTop: 0.005, gripBottom: 0.017, // wheels touch the keel 5 to 17 mm below the wing deck
  feedSpeed: 0.5, // m/s, hand feed into the wheels
  tableHeight: 0.75, pivotHeight: 0.112, deckAbovePivot: 0.059, wheelAhead: 0.05,
  // Shot-to-shot spread (1 sigma), assumed: supply and dial, wingnut, seating, room air.
  sigma: { power: 0.015, angle: 0.4, attitude: 0.5, bank: 1, wind: 0.08 },
};
const PAPER = { refined: true, realistic: true, gsm: 80, microns: 102, humidity: 0.45 };
const rad = Math.PI / 180;

// Speed the plane leaves the wheels at. The wheels grip only the keel between 5 and 17 mm below
// the wings, so a shallow or sharply tapered keel gets less traction for less of its length.
export function exitSpeed({ power, mass, length, keel, noseKeel }, rig = RIG) {
  const kt = rig.volts / ((rig.noLoadRpm * 2 * Math.PI) / 60); // V s/rad = N m/A
  const ohms = rig.volts / rig.stallAmps;
  const torque = (w) => (kt * ((power / 100) * rig.volts - kt * w)) / ohms - kt * rig.noLoadAmps - rig.windage * w * w;
  let lo = 0, hi = (rig.volts / kt) * 1.1;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (torque(m) > 0) lo = m; else hi = m; }
  const spinUp = lo * rig.wheelR;
  let w = lo, v = rig.feedSpeed, s = 0;
  const dt = 2e-5;
  while (s < length) {
    const depth = noseKeel + (keel - noseKeel) * (s / length);
    const grip = Math.max(0, Math.min(depth, rig.gripBottom) - rig.gripTop) / (rig.gripBottom - rig.gripTop);
    const room = w * rig.wheelR * (1 - rig.slip) - v;
    const force = room > 0 ? Math.min(2 * rig.friction * rig.pinchN * grip, (mass * room) / dt) : 0;
    w += ((torque(w) - (force / 2) * rig.wheelR) / rig.inertia) * dt;
    v += (force / mass) * dt;
    s += v * dt;
  }
  return { speed: v, wheelRpm: (lo * 60) / (2 * Math.PI), wheelSpeed: spinUp };
}

const keelOf = (entry) => {
  const k = entry.actions.find((a) => a.type === "keel");
  return { keel: k.height, noseKeel: k.noseHeight };
};

// One shot. noise is null for a perfect rig, or a random source for shot-to-shot spread.
export function shoot(entry, { angle, power }, noise = null, rig = RIG, keepFlight = false) {
  const gauss = (s) => noise ? s * Math.sqrt(-2 * Math.log(1 - noise())) * Math.cos(2 * Math.PI * noise()) : 0;
  const sheet = paper(entry, PAPER), b = sheet.b;
  const { speed } = exitSpeed({ power: power * (1 + gauss(rig.sigma.power)), mass: b.mass, length: b.spans[0], ...keelOf(entry) }, rig);
  const a = angle + gauss(rig.sigma.angle);
  const ahead = rig.wheelAhead + b.spans[0] / 2;
  const height = rig.tableHeight + rig.pivotHeight + rig.deckAbovePivot * Math.cos(a * rad) + ahead * Math.sin(a * rad);
  // The wings slide flat along the deck, so the plane leaves at its zero-lift attitude (offset 0).
  const path = fly(b, {
    sheet, speed, angle: a, offset: gauss(rig.sigma.attitude), bank: gauss(rig.sigma.bank),
    wind: gauss(rig.sigma.wind), height, maxTime: 28, dt: 0.001,
  });
  const end = path.at(-1);
  const r = (x) => Math.round(x * 100) / 100;
  return { exitSpeed: r(speed), distance: r(end.pos[0]), drift: r(end.pos[1]), time: r(end.t), peak: r(Math.max(...path.map((p) => -p.pos[2]))),
    ...(keepFlight ? { sheet, path } : {}) };
}

export const classicDart = baselines.find((b) => b.name === "Classic Dart");

export const SHOTS_PER_TEST = 3, FINAL_SHOTS = 16, DEFAULT_TESTS = 6;
const FINAL_SEED = 77001;
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

// Distances behind the launcher count as zero, as in the flight tracks.
export function volley(entry, settings, shots, seed) {
  const random = rng(seed);
  const results = Array.from({ length: shots }, () => shoot(entry, settings, random));
  return { shots: results, meanDistance: Math.round(mean(results.map((r) => Math.max(0, r.distance))) * 100) / 100 };
}
export const finalVolley = (entry, settings) => volley(entry, settings, FINAL_SHOTS, FINAL_SEED);

export const TASKS = {
  dart: { label: "Launcher tuning (Classic Dart)", design: false },
  design: { label: "Design and launch", design: true },
};

export function scoreLauncher(distance, [low, high]) {
  if (!(distance > 0)) return 0;
  const s = distance <= low ? (20 * distance) / low : 20 + (80 * (distance - low)) / (high - low);
  return Math.round(Math.min(100, s) * 10) / 10;
}

// Read a model reply: launcher settings, plus a plane in the design task.
export function parseReply(task, reply) {
  const bad = (code, error) => ({ ok: false, code, error });
  let spec;
  try { spec = extractJson(reply); } catch (e) { return bad("JSON_PARSE_ERROR", e.message); }
  const raw = spec?.launcher ?? spec;
  const settings = { angle: raw?.angle_deg, power: raw?.power_pct };
  for (const [key, field] of [["angle", "angle_deg"], ["power", "power_pct"]]) {
    const [lo, hi] = LIMITS[key], v = settings[key];
    if (typeof v !== "number" || !Number.isFinite(v)) return bad("BAD_SETTINGS", `${field} must be a number`);
    if (v < lo || v > hi) return bad("BAD_SETTINGS", `${field} must be between ${lo} and ${hi}, got ${v}`);
  }
  if (!TASKS[task].design) return { ok: true, settings, entry: classicDart };
  const plane = compileSubmission(spec, { microns: PAPER.microns });
  return plane.ok ? { ok: true, settings, entry: plane.entry } : bad(plane.code, plane.error);
}

// One test volley. The result and feedback depend only on the reply, the session seed and the test number.
export function runTest(task, reply, seed, test) {
  const p = parseReply(task, reply);
  if (!p.ok) return { ...p, feedback: `INVALID (${p.code}): ${p.error}. This test is used up.` };
  const { shots, meanDistance } = volley(p.entry, p.settings, SHOTS_PER_TEST, seed * 1000 + test);
  const lines = shots.map((r, i) =>
    `  shot ${i + 1}: distance ${r.distance.toFixed(1)} m, exit speed ${r.exitSpeed.toFixed(1)} m/s, peak height ${r.peak.toFixed(1)} m, time ${r.time.toFixed(1)} s, sideways ${r.drift.toFixed(1)} m`);
  return { ok: true, settings: p.settings, shots, meanDistance,
    feedback: `angle ${p.settings.angle} deg, power ${p.settings.power}%: mean ${meanDistance.toFixed(1)} m\n${lines.join("\n")}` };
}

export function runFinal(task, reply, anchors) {
  const p = parseReply(task, reply);
  if (!p.ok) return { ...p, meanDistance: 0, score: 0 };
  const v = finalVolley(p.entry, p.settings);
  return { ok: true, settings: p.settings, ...(TASKS[task].design ? { entry: p.entry } : {}), ...v, score: scoreLauncher(v.meanDistance, anchors) };
}

export function launcherPrompt(task) {
  const keel = keelOf(classicDart);
  const head = `# PaperPlaneBench: Launcher Challenge

A tabletop machine launches paper planes. Two counter-rotating foam wheels under a slotted deck pinch the plane's keel and throw it forward. The wings slide flat along the deck.

## The launcher
- Wheels: 55 mm diameter, 12 mm wide foam. Each is driven directly by an RS-550 motor: 12 V, 22,000 RPM with no load.
- \`power_pct\` is the PWM dial, ${LIMITS.power[0]} to ${LIMITS.power[1]}. More power means faster wheels. The foam slips, so planes leave slower than the wheel rim moves.
- \`angle_deg\` is the launch angle above horizontal, ${LIMITS.angle[0]} to ${LIMITS.angle[1]}.
- The wheels touch the keel only from 5 mm to 17 mm below the wings. A shallow keel, or one that tapers to nothing at the nose, gets less grip, and grip limits top speed.
- The launcher stands on a 0.75 m table, indoors in nearly still air. Planes land on the floor.
- Every shot varies a little: dial, angle, seating and air.

The paper is flexible A4, 80 gsm. Fast launches bend it, which changes how it flies.
`;
  const goal = `
## Goal
Maximise the **mean horizontal distance** over ${FINAL_SHOTS} new shots at your final settings. Shots that land behind the launcher count as zero.`;
  if (task === "dart") return `${head}
## The plane
A Classic Dart: 303 mm long, 167 mm wingspan, 5.0 g, no trim. Its keel is ${keel.keel * 1000} mm deep at the tail and tapers to ${keel.noseKeel * 1000} mm at the nose. You can't change it.
${goal}

## Reply format
Return ONLY a JSON object: {"angle_deg": <number>, "power_pct": <number>}
`;
  return `${head}${goal}
You design the plane as well as the settings. Add a \`launcher\` object to the design JSON:
"launcher": {"angle_deg": <number>, "power_pct": <number>}

The rules for the plane follow. Ignore any throwing speeds they mention: this machine is the only launcher.

`;
}
