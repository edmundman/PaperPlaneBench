import { mode } from "./compliance.js";
import { panels } from "./model.js";
import { replay } from "./sheet.js";
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = ([a, b, c], [x, y, z]) => [
  b * z - c * y,
  c * x - a * z,
  a * y - b * x,
];
export const sub = (p, q) => p.map((v, i) => v - q[i]);
export const add = (p, q) => p.map((v, i) => v + q[i]);
export const mul = (p, t) => p.map((x) => x * t);
const unit = (v) => mul(v, 1 / Math.hypot(...v));
const zero = () => [0, 0, 0];
function normal(poly) {
  let n = zero();
  for (let j = 2; j < poly.length; j++)
    n = add(n, cross(sub(poly[j - 1], poly[0]), sub(poly[j], poly[0])));
  return mul(n, 0.5);
}
function split(poly, n, k) {
  const a = [],
    b = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length];
    const u = dot(p, n) - k,
      v = dot(q, n) - k;
    if (u >= -1e-9) a.push(p);
    if (u <= 1e-9) b.push(p);
    if (u * v < 0 && Math.min(Math.abs(u), Math.abs(v)) > 1e-9) {
      const mid = add(p, mul(sub(q, p), u / (u - v)));
      a.push(mid);
      b.push(mid);
    }
  }
  return [a, b];
}
// Subtract a convex coplanar cover. Each outside piece is disjoint.
function difference(poly, edges) {
  for (const [n, k] of edges)
    if (poly.every((p) => dot(p, n) <= k + 1e-9)) return [poly];
  const out = [];
  for (const [n, k] of edges) {
    const [a, b] = split(poly, n, k);
    if (b.length >= 3) out.push(b);
    if (a.length < 3) return out;
    poly = a;
  }
  return out;
}
export function exposed(polys) {
  const groups = [],
    faces = [];
  for (const poly of polys) {
    const v = normal(poly),
      area = Math.hypot(...v);
    if (area < 1e-11) continue;
    const n = mul(v, 1 / area);
    let g = groups.find(
      (g) =>
        Math.abs(dot(g.n, n)) > 1 - 1e-9 &&
        poly.every((p) => Math.abs(dot(g.n, p) - g.k) < 1e-7),
    );
    if (!g) {
      g = { n, k: dot(n, poly[0]), parts: [] };
      groups.push(g);
    }
    g.parts.push({ poly, n, area });
  }
  for (const { parts, n } of groups) {
    const cutters = [];
    for (const p of parts.sort((a, b) => b.area - a.area)) {
      let pieces = [p.poly];
      for (const edges of cutters) {
        pieces = pieces.flatMap((poly) => difference(poly, edges));
        if (!pieces.length) break;
      }
      for (const poly of pieces)
        if (Math.hypot(...normal(poly)) > 1e-10) faces.push({ poly, n });
      if (pieces.length)
        cutters.push(
          p.poly.flatMap((pt, i) => {
            const side = cross(p.n, sub(p.poly[(i + 1) % p.poly.length], pt));
            if (dot(side, side) < 1e-18) return [];
            const u = unit(side);
            return [[u, dot(u, pt)]];
          }),
        );
    }
  }
  return faces;
}
function inverse(m) {
  const cols = [cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1])];
  const det = dot(cols[0], m[0]);
  if (!(det > 0)) throw Error("Inertia");
  return cols.map((c) => mul(c, 1 / det));
}
export function geometry(input) {
  // Aircraft axes forward, right, down. The top edge of A4 is forward.
  return input.d
    ? panels(input.d).map((l) => l.points.map(([x, y, z]) => [0.1485 - z, x, -y]))
    : replay(input.actions, input.landscape)
        .at(-1)
        .map((f) => f.map(([x, y, z]) => [-y, x, -z]));
}
export function frameFrom(polys, cell = 0.05, gsm = 80, payload) {
  const rhoS = gsm / 1000;
  const samples = [];
  for (const poly of polys)
    for (let i = 2; i < poly.length; i++) {
      const tri = [poly[0], poly[i - 1], poly[i]],
        m = (Math.hypot(...normal(tri)) * rhoS) / 3;
      const offset = mul(tri.reduce(add), 1 / 6);
      for (const p of tri) samples.push([add(mul(p, 0.5), offset), m]);
    }
  let mass = 0,
    cg = zero();
  for (const [p, m] of samples) {
    mass += m;
    cg = add(cg, mul(p, m));
  }
  if (Math.abs(mass - 0.06237 * rhoS) > 1e-8 * (gsm / 80))
    throw Error("A4 mass mismatch");
  // Point mass on the folded sheet's longitudinal axis, from the sheet origin.
  // Include it before computing the inertia tensor and centring aerodynamic patches.
  if (payload) {
    const { xBodyM, massKg } = payload;
    if (!Number.isFinite(xBodyM) || !Number.isFinite(massKg) || massKg <= 0)
      throw new RangeError("Invalid payload");
    const point = [xBodyM, 0, 0];
    samples.push([point, massKg]);
    cg = add(cg, mul(point, massKg));
    mass += massKg;
  }
  cg = mul(cg, 1 / mass);
  const I = [zero(), zero(), zero()];
  for (const [p, m] of samples) {
    const v = sub(p, cg);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        I[i][j] += m * ((i === j ? dot(v, v) : 0) - v[i] * v[j]);
  }
  const faces = exposed(polys).map(({ poly, n }) => ({
    poly: poly.map((p) => sub(p, cg)),
    n,
  }));
  const points = [
    ...new Map(
      faces
        .flatMap((f) => f.poly)
        .map((p) => [p.map((x) => Math.round(x * 1e7)).join(), p]),
    ).values(),
  ];
  const spans = [0, 1, 2].map(
    (i) =>
      Math.max(...points.map((p) => p[i])) -
      Math.min(...points.map((p) => p[i])),
  );
  const bins = new Map();
  let area = 0;
  for (const { poly, n } of faces) {
    let parts = [poly];
    for (let j = 0; j < 2; j++) {
      const axis = zero();
      axis[j] = 1;
      const lo = Math.min(...poly.map((p) => p[j])),
        hi = Math.max(...poly.map((p) => p[j]));
      for (
        let k = (Math.floor(lo / cell) + 1) * cell;
        k < hi - 1e-8;
        k += cell
      ) {
        parts = parts.flatMap((p) =>
          split(p, axis, k).filter((a) => a.length >= 3),
        );
      }
    }
    for (const f of parts) {
      for (let i = 2; i < f.length; i++) {
        const tri = [f[0], f[i - 1], f[i]],
          a = Math.hypot(...normal(tri));
        if (a < 1e-12) continue;
        const center = mul(tri.reduce(add), 1 / 3);
        const key = [
          Math.floor(center[0] / cell),
          Math.floor(center[1] / cell),
          ...n.map((x) => Math.round(x * 1e5)),
          Math.round(dot(n, center) * 1e6),
        ].join();
        if (!bins.has(key)) bins.set(key, { r: zero(), n, a: 0, polys: [] });
        const bin = bins.get(key);
        bin.polys.push(tri);
        bin.r = add(bin.r, mul(center, a));
        bin.a += a;
        area += a;
      }
    }
  }
  const patches = [...bins.values()].map(({ r, n, a, polys }) => ({
    r: mul(r, 1 / a),
    n,
    a,
    polys,
  }));
  const ar = spans[1] ** 2 / area;
  return {
    mode: mode(samples, cg, mass, spans[1] / 2),
    cg,
    mass,
    I,
    inv: inverse(I),
    patches,
    area,
    ar,
    spans,
    faces,
    points,
  };
}
export const airframe = (input, cell, gsm = 80, payload) =>
  frameFrom(geometry(input), cell, gsm, payload);
