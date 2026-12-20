import { bend, deflect, dz } from "./compliance.js";
import { dot, cross, add, mul, sub } from "./airframe.js";
const rad = Math.PI / 180;
export function transform([a, b, c, d]) {
  return [
    [1 - 2 * (c * c + d * d), 2 * (b * c - a * d), 2 * (b * d + a * c)],
    [2 * (b * c + a * d), 1 - 2 * (b * b + d * d), 2 * (c * d - a * b)],
    [2 * (b * d - a * c), 2 * (c * d + a * b), 1 - 2 * (b * b + c * c)],
  ];
}
export const apply = (m, p) => m.map((v) => dot(v, p));
function transpose(m, p) {
  return [0, 1, 2].map((i) => p[0] * m[0][i] + p[1] * m[1][i] + p[2] * m[2][i]);
}
// Li et al., JFM 937 (2022), eqs 5.2 and 5.6. Fraction of mean chord.
export function pressureOffset(alpha) {
  const f = (1 - Math.tanh((alpha - 14 * rad) / (6 * rad))) / 2;
  return (
    f * (0.3 - 3.5 * alpha ** 2) + (1 - f) * 0.2 * (1 - alpha / (Math.PI / 2))
  );
}
export function loads(b, v, w, report = false, model = {}) {
  const tip = model.D ? bend(b, loads(b, v, w, true).detail, model.D) : 0;
  const slope = (2 * Math.PI * b.ar) / (b.ar + 2);
  let F = [0, 0, 0],
    M = [0, 0, 0];
  const detail = [];
  for (const patch of b.patches) {
    const { r, n } = tip ? deflect(b, patch, tip) : patch,
      a = patch.a;
    const u = add(v, cross(w, r)),
      speed = Math.hypot(...u);
    const vn = dot(u, n),
      s = vn / (speed + 1e-9);
    const k = -0.6125 * a * speed;
    const dx = model.moving
      ? (Math.sign(u[0]) *
          pressureOffset(Math.asin(Math.min(1, Math.abs(s)))) *
          b.area) /
        b.spans[1]
      : (model.cp || 0) * b.spans[0];
    // Evaluate normal velocity at the same point as its applied load.
    const flow = dx ? add(u, [0, w[2] * dx, -w[1] * dx]) : u;
    const speedN = dx ? Math.hypot(...flow) : speed;
    const vnN = dx ? dot(flow, n) : vn;
    const sn = vnN / (speedN + 1e-9);
    const normal =
      -0.6125 * a * speedN * vnN * (slope + (1.28 - slope) * sn * sn);
    const force = add(mul(n, normal), mul(u, k * 0.022));
    F = add(F, force);
    M = add(M, cross(r, force));
    // Perturb the normal force application point along the chord.
    if (dx) M = add(M, cross([dx, 0, 0], mul(n, normal)));
    if (report) detail.push({ r, force, pressure: normal / a });
  }
  return { F, M, detail, tip };
}
function rate(b, s, wind, model, response) {
  const [x, y, z, u, v, w, a, i, j, k, p, q, r] = s;
  const R = transform([a, i, j, k]),
    omega = [p, q, r];
  const {
    F,
    M,
    tip = 0,
  } = response ?? loads(b, transpose(R, [u, v - wind, w]), omega, false, model);
  const acc = mul(apply(R, F), 1 / b.mass);
  acc[2] += 9.81;
  const spin = apply(b.inv, sub(M, cross(omega, apply(b.I, omega))));
  return {
    tip,
    k: [
      u,
      v,
      w,
      ...acc,
      -(i * p + j * q + k * r) / 2,
      (a * p + j * r - k * q) / 2,
      (a * q + k * p - i * r) / 2,
      (a * r + i * q - j * p) / 2,
      ...spin,
    ],
  };
}
function step(s, k, h) {
  const out = s.map((x, i) => x + k[i] * h);
  const norm = Math.hypot(...out.slice(6, 10));
  for (let j = 6; j < 10; j++) out[j] /= norm;
  return out;
}
export function fly(
  b,
  {
    speed = 8,
    angle = 8,
    offset = 4,
    wind = 0,
    bank = 0,
    height = 1.6,
    dt = 0.005,
    maxTime = 10,
    ceilingM = Infinity,
    model = {},
    sheet = null,
  } = {},
) {
  const theta = ((angle + offset) * rad) / 2,
    phi = (bank * rad) / 2;
  let s = [
    0,
    0,
    -height,
    speed * Math.cos(angle * rad),
    0,
    -speed * Math.sin(angle * rad),
    Math.cos(theta) * Math.cos(phi),
    Math.cos(theta) * Math.sin(phi),
    Math.sin(theta) * Math.cos(phi),
    -Math.sin(theta) * Math.sin(phi),
    0,
    0,
    0,
  ];
  const path = [];
  for (let i = 0; i * dt <= maxTime; i++) {
    const rot = transform(s.slice(6, 10));
    const flex = sheet?.q.slice();
    const aero = sheet?.flow(
      transpose(rot, [s[3], s[4] - wind, s[5]]),
      s.slice(10, 13),
      dt,
      false,
      null,
      -s[2],
    );
    const { k, tip } = rate(b, s, wind, model, aero);
    let clearance = -s[2], top = -s[2];
    if (sheet) {
      for (const { r, B, skin } of sheet.coords) {
        let z = 0;
        for (let j = 0; j < B.length; j++) z += B[j] * flex[j];
        const altitude = -s[2] - dot(rot[2], r) - rot[2][2] * z;
        clearance = Math.min(clearance, altitude - skin);
        top = Math.max(top, altitude + skin);
      }
    } else
      for (const p of b.points) {
        const altitude = -s[2] - dot(rot[2], p) - rot[2][2] * dz(b.mode, p[1], tip);
        clearance = Math.min(clearance, altitude);
        top = Math.max(top, altitude);
      }
    const point = {
      t: i * dt,
      pos: s.slice(0, 3),
      q: s.slice(6, 10),
      speed: Math.hypot(...s.slice(3, 6)),
      tip,
      flex,
      clearance,
      top,
    };
    if (!Number.isFinite(clearance + top)) throw Error("Non-finite trajectory");
    if (top >= ceilingM) {
      const prev = path.at(-1);
      const end = prev ? interpolate(prev, point, (ceilingM - prev.top) / (top - prev.top)) : point;
      end.ceilingHit = true;
      path.push(end);
      return path;
    }
    if (i && clearance <= 0) {
      const prev = path.at(-1);
      const end = interpolate(
        prev,
        point,
        prev.clearance / (prev.clearance - clearance),
      );
      end.clearance = 0;
      path.push(end);
      return path;
    }
    path.push(point);

    s = step(s, rate(b, step(s, k, dt * 0.5), wind, model, aero).k, dt);
  }
  throw Error(`No touchdown in ${maxTime} s`);
}
function interpolate(a, b, u) {
  const mix = (x, y) => x + (y - x) * u;
  const q = a.q.map((x, i) => mix(x, b.q[i]));
  return {
    t: mix(a.t, b.t),
    flex: a.flex?.map((v, i) => mix(v, b.flex[i])),
    tip: mix(a.tip || 0, b.tip || 0),
    pos: a.pos.map((x, i) => mix(x, b.pos[i])),
    q: mul(q, 1 / Math.hypot(...q)),
    speed: mix(a.speed, b.speed),
    top: mix(a.top, b.top),
    clearance: mix(a.clearance, b.clearance),
  };
}
export function sample(path, t) {
  if (t >= path.at(-1).t) return path.at(-1);
  if (t <= 0) return path[0];
  const j = Math.min(path.length - 2, Math.floor(t / path[1].t));
  return interpolate(
    path[j],
    path[j + 1],
    (t - path[j].t) / (path[j + 1].t - path[j].t),
  );
}
