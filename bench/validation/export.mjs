// Export each plane's rigid static aerodynamics from our simulator, and its planform for an
// independent vortex-lattice check (bench/validation/vlm.py).
// Usage: node bench/validation/export.mjs [out.json]
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { paper } from "../../sim/paper.js";
import { compileSubmission } from "../schema.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (f) => JSON.parse(fs.readFileSync(root + f, "utf8"));
const ALPHAS = [-4, -2, 0, 2, 4, 6, 8, 10, 12, 16, 20, 25, 30];
const SPEED = 10;

// Flat test planforms that match the wind-tunnel models (rectangular and delta flat plates).
// They are built as fold-free sheets with a minimal keel, then only the wing faces are used.
function designs() {
  const out = read("sim/baselines.json").map((e) => ({ id: e.name, entry: e }));
  for (const file of fs.readdirSync(root + "bench/records").filter((f) => f.endsWith(".json"))) {
    out.push({ id: file.replace(".json", ""), entry: compileSubmission(read("bench/records/" + file)).entry });
  }
  const cal = read("bench/calibration.json");
  out.push({ id: "Search best WR", entry: compileSubmission(cal.tracks.wr_distance.best.design).entry });
  return out;
}

// Rigid static forces: converge the pressure lag at fixed attitude with the flex held at zero.
export function staticAero(entry, { speed = SPEED, alphas = ALPHAS, gsm, realistic = true, ...aero } = {}) {
  const sh = paper(entry, { realistic, microns: 102, ...(gsm ? { gsm } : {}), ...aero });
  const reset = () => { for (const k of ["q", "v", "set", "slip"]) sh[k].fill(0); };
  const qS = 0.5 * 1.225 * speed * speed * sh.b.area;
  const cbar = sh.b.area / sh.b.spans[1];
  const rows = [];
  for (const deg of alphas) {
    const a = (deg * Math.PI) / 180;
    const V = [speed * Math.cos(a), 0, speed * Math.sin(a)]; // body moves forward and down: wind from below
    for (const p of sh.patch) p.pressure = 0;
    let out;
    for (let i = 0; i < 40; i++) {
      reset();
      out = sh.flow(V, [0, 0, 0], 0.005, false, null, 10);
    }
    reset();
    const { F, M } = out;
    const lift = F[0] * Math.sin(a) - F[2] * Math.cos(a);
    const drag = -(F[0] * Math.cos(a) + F[2] * Math.sin(a));
    rows.push({ alpha: deg, CL: lift / qS, CD: drag / qS, Cm: M[1] / (qS * cbar) });
  }
  return { area: sh.b.area, span: sh.b.spans[1], cbar, ar: sh.b.ar, rows };
}

// Wing faces (|n_z| > 0.5) and keel faces in the CG-centred body frame (x forward, y right, z down).
function geometry(entry) {
  const sh = paper(entry, { realistic: true, microns: 102 });
  const wing = [], keel = [];
  for (const p of sh.b.patches) for (const tri of p.polys) (Math.abs(p.n[2]) > 0.5 ? wing : keel).push(tri);
  return { wing, keel };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = designs().map(({ id, entry }) => ({ id, ours: staticAero(entry), geometry: geometry(entry) }));
  const file = process.argv[2] ?? "/tmp/planes.json";
  fs.writeFileSync(file, JSON.stringify(out));
  for (const d of out) {
    const r = d.ours.rows, at = (x) => r.find((q) => q.alpha === x);
    const cla = ((at(4).CL - at(0).CL) / 4) * 57.3, cma = ((at(4).Cm - at(0).Cm) / 4) * 57.3;
    console.log(`${d.id.padEnd(40)} AR ${d.ours.ar.toFixed(2)}  CLa ${cla.toFixed(2)}/rad  dCm/dCL ${(cma / cla).toFixed(3)}  CL0 ${at(0).CL.toFixed(3)}  L/Dmax ${Math.max(...r.map((q) => q.CL / q.CD)).toFixed(2)}`);
  }
}
