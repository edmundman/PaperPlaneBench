// Full-frame task clips for the site, driven frame by frame from bench/record-clips.mjs.
import * as T from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import showcase from "../bench/showcase.json" with { type: "json" };
import launcherStl from "../hardware/paper_plane_launcher_assembly.stl";
import { RIG, classicDart, shoot } from "../bench/launcher.js";
import { TRACKS } from "../bench/judge.js";
import { field } from "../sim/field.js";
import { paper } from "../sim/paper.js";
import { fly, sample } from "../sim/panelFlight.js";

const PLANES = {
  dart: ["Classic Dart", "Classic Dart", "#64748b"],
  suzanne: ["Suzanne", "Suzanne", "#e11d48"],
  mach5: ["Mach 5", "Mach 5", "#1d4ed8"],
  nakamura: ["Nakamura", "Nakamura Lock", "#d97706"],
  apex: ["Apex-100", "Apex-100", "#dc2626"],
  horizon: ["Horizon", "Horizon", "#0284c7"],
  cloud: ["Cloud-9", "Cloud-9", "#0d9488"],
  opus: ["claude-opus-5-6", "Claude Opus 5.6", "#0f766e"],
  gpt: ["gpt-6.3-astra", "GPT-6.3", "#111827"],
  neon: ["gemini-4-neon", "Gemini 4 Neon", "#2563eb"],
  sWr: ["Search best: World-Record", "Search: distance", "#7c3aed"],
  sHang: ["Search best: Hang-Time", "Search: hang time", "#ca8a04"],
  sWind: ["Search best: Crosswind", "Search: crosswind", "#db2777"],
  sPay: ["Search best: Tail", "Search: payload", "#16a34a"],
  sHumid: ["Search best: Humid", "Search: thin paper", "#ea580c"],
};
const CLIPS = {
  cruiser: { planes: ["opus", "gpt", "neon", "nakamura", "dart"], throw: { speed: 11, angle: 12, wind: 0 } },
  wr_distance: { planes: ["opus", "gpt", "neon", "sHumid", "suzanne", "dart"], throw: { speed: 32, angle: 38, wind: 0 }, scale: 7 },
  hang_time: { planes: ["opus", "gpt", "neon", "sHang", "dart"], throw: { speed: 15, angle: 76, wind: 0.4 } },
  ceiling_cap: { planes: ["opus", "gpt", "neon", "horizon", "dart"], throw: { speed: 12, angle: 6, wind: 0 } },
  crosswind: { planes: ["opus", "gpt", "neon", "sWind", "dart"], throw: { speed: 13, angle: 12, wind: 2.5 }, yaw: -0.75, elev: 0.34 },
  tail_payload: { planes: ["opus", "gpt", "neon", "sPay", "dart"], throw: { speed: 12, angle: 12, wind: 0 }, payload: true },
  humid_thin: { planes: ["opus", "gpt", "neon", "sWr", "dart"], throw: { speed: 16, angle: 16, wind: 0 } },
  launcher_dart: { shots: [["dart", 12, 20, "20% power", "#0284c7"], ["dart", 12, 33, "33% power", "#16a34a"], ["dart", 12, 40, "40% power", "#dc2626"]] },
  launcher_design: { shots: [["sHumid", 37.5, 62.5], ["apex", 15, 50], ["mach5", 30, 45], ["dart", 12, 32.5]], scale: 6 },
};
const lookup = (key) => {
  const [prefix, label, color] = PLANES[key];
  const rec = showcase.entries.find((e) => e.ok && (e.model === prefix || e.entry.name.startsWith(prefix)));
  return { ...rec, label, color };
};

function machine(scene, scale) {
  const g = new STLLoader().parse(launcherStl.buffer.slice(launcherStl.byteOffset, launcherStl.byteOffset + launcherStl.byteLength));
  g.rotateX(-Math.PI / 2).scale(0.001 * scale, 0.001 * scale, 0.001 * scale);
  g.computeVertexNormals();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, top = RIG.tableHeight, rig = new T.Group();
  const body = new T.Mesh(g, new T.MeshLambertMaterial({ color: 0xff6029, flatShading: true }));
  body.position.set(-max.x, top - min.y, -(min.z + max.z) / 2);
  const wood = new T.MeshLambertMaterial({ color: 0xd9b48a }), w = (max.x - min.x) * 1.25, d = (max.z - min.z) * 1.2, x = -(max.x - min.x) / 2;
  const box = (a, b, c, px, py, pz) => { const m = new T.Mesh(new T.BoxGeometry(a, b, c), wood); m.position.set(px, py, pz); rig.add(m); };
  box(w, 0.06, d, x, top - 0.03, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.07, top - 0.06, 0.07, x + sx * (w / 2 - 0.08), (top - 0.06) / 2, sz * (d / 2 - 0.08));
  rig.add(body);
  scene.add(rig);
}

window.setup = (id, { labels = true } = {}) => {
  const clip = CLIPS[id], scale = clip.scale ?? 4.2, track = TRACKS[id];
  const runs = clip.shots
    ? clip.shots.map(([key, angle, power, label, color]) => {
        const p = lookup(key), s = shoot(key === "dart" ? classicDart : p.entry, { angle, power }, null, RIG, true);
        return { ...p.entry, name: label ?? `${p.label} ${angle}°/${power}%`, color: color ?? p.color, b: s.sheet.b, sheet: s.sheet, path: s.path, lane: 0 };
      })
    : clip.planes.map((key) => {
        const p = lookup(key), sheet = paper(p.entry, { ...track.options, payload: track.payload });
        return { ...p.entry, name: p.label, color: p.color, b: sheet.b, sheet, path: fly(sheet.b, { ceilingM: track.ceilingM, ...track.flight, ...clip.throw, sheet, dt: 0.001 }) };
      });
  runs.forEach((r, i) => { r.lane ??= (i - (runs.length - 1) / 2) * 1.5; });
  const view = field(document.getElementById("stage"));
  if (clip.shots) machine(view.scene, scale);
  view.setCeiling(track?.ceilingM || 0);
  view.load(runs);
  view.scale(scale);
  const duration = Math.max(...runs.map((r) => r.path.at(-1).t));
  // Aim at the space flown so far, and stand just far enough back to hold every path in frame.
  const N = 200, yaw = clip.yaw ?? -0.22, elev = clip.elev ?? 0.2;
  const dir = new T.Vector3(Math.sin(yaw) * Math.cos(elev), Math.sin(elev), Math.cos(yaw) * Math.cos(elev));
  const probe = new T.PerspectiveCamera(45, innerWidth / innerHeight, 0.025, 1200), v = new T.Vector3();
  const seen = [new T.Vector3(-1.5, 0, 0), new T.Vector3(6, 2.4, 0)], keys = [];
  let far = 6, near = -1.5, high = 2.6;
  for (let i = 0; i <= N; i++) {
    for (const r of runs) {
      const p = sample(r.path, (duration * i) / N).pos;
      far = Math.max(far, p[0]);
      near = Math.min(near, p[0]);
      high = Math.max(high, -p[2]);
      seen.push(new T.Vector3(p[0], -p[2], p[1] + r.lane));
    }
    const target = new T.Vector3((near + far) / 2, high * 0.46, 0);
    let lo = 4, hi = 200;
    for (let k = 0; k < 22; k++) {
      const d = (lo + hi) / 2;
      probe.position.copy(target).addScaledVector(dir, d);
      probe.lookAt(target);
      probe.updateMatrixWorld();
      const fits = seen.every((q) => { v.copy(q).project(probe); return v.z < 1 && Math.abs(v.x) < 0.84 && Math.abs(v.y) < 0.78; });
      if (fits) hi = d; else lo = d;
    }
    keys.push([target.x, target.y, hi]);
  }
  const smooth = keys.map((_, i) => {
    const w = keys.slice(Math.max(0, i - 12), i + 13);
    return [0, 1, 2].map((k) => w.reduce((a, q) => a + q[k], 0) / w.length);
  });
  let shown = null;
  view.film((camera, targets, t) => {
    const at = Math.min(N, (t / duration) * N + 14), i = Math.floor(at), f = at - i, j = Math.min(N, i + 1);
    const [x, y, d] = smooth[i].map((q, k) => q + f * (smooth[j][k] - q));
    camera.position.set(x, y, 0).addScaledVector(dir, d);
    camera.lookAt(x, y, 0);
    camera.updateMatrixWorld();
    shown = targets.map((q) => q.clone().project(camera));
  });
  const tags = [...document.querySelectorAll(".airlabels > div")];
  document.querySelector(".airlabels").style.display = labels ? "" : "none";
  window.draw = (u) => {
    const t = duration * u;
    runs.forEach((r, i) => {
      const p = sample(r.path, t);
      tags[i].innerHTML = "";
      const b = document.createElement("b");
      b.textContent = id === "hang_time" ? `${Math.min(t, r.path.at(-1).t).toFixed(1)} s` : `${p.pos[0].toFixed(1)} m`;
      tags[i].append(r.name + " ", b);
    });
    view.render(t);
    // Keep whole labels in frame and stack the ones that would overlap.
    const placed = [];
    shown.forEach((p, i) => {
      const el = tags[i];
      el.hidden = false;
      const w = el.offsetWidth, h = el.offsetHeight;
      const x = Math.max(w / 2 + 12, Math.min(innerWidth - w / 2 - 12, ((p.x + 1) * innerWidth) / 2));
      let y = ((1 - p.y) * innerHeight) / 2 - 40;
      for (let hit; (hit = placed.find((q) => Math.abs(q.x - x) < (q.w + w) / 2 + 6 && Math.abs(q.y - y) < h + 4)); ) y = hit.y - h - 5;
      placed.push({ x, y, w });
      el.style.left = x + "px";
      el.style.top = y + "px";
    });
  };
  window.draw(0);
  return { duration, results: runs.map((r) => [r.name, +r.path.at(-1).pos[0].toFixed(1), +r.path.at(-1).pos[1].toFixed(1), +r.path.at(-1).t.toFixed(1)]) };
};
window.clips = Object.keys(CLIPS);
