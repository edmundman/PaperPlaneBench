// Symmetric cantilever mode, normalized to unit tip displacement.
export const phi = (u) => (u * u * (6 - 4 * u + u * u)) / 3;
export function mode(samples, cg, mass, L) {
  let mean = 0,
    stiffness = 0;
  for (const [p, m] of samples) {
    const u = Math.abs(p[1] - cg[1]) / L;
    mean += (m * phi(u)) / mass;
    // Integral of curvature squared over material area, counting slipping layers.
    stiffness += (m / 0.08) * ((4 * (1 - u) ** 2) / L ** 2) ** 2;
  }
  return { mean, stiffness, L };
}
export function bend(b, detail, D) {
  const { mean, stiffness, L } = b.mode;
  let f = 0;
  for (const { r, force } of detail)
    f += force[2] * (phi(Math.abs(r[1]) / L) - mean);
  const limit = 0.2 * L;
  return limit * Math.tanh(f / (D * stiffness * limit));
}
export function dz({ mean, L }, y, tip) {
  return tip * (phi(Math.abs(y) / L) - mean);
}
export function deflect(b, patch, tip) {
  const { r, n } = patch,
    y = r[1],
    L = b.mode.L,
    u = Math.abs(y) / L;
  const slope = (tip * Math.sign(y) * (4 / 3) * (1 - (1 - u) ** 3)) / L;
  const ny = n[1] - slope * n[2],
    size = Math.hypot(n[0], ny, n[2]);
  return {
    r: [r[0], y, r[2] + dz(b.mode, y, tip)],
    n: [n[0] / size, ny / size, n[2] / size],
  };
}
export const scenarios = [
  ["Rigid · original model", {}],
  ["Flex · 0.30 mN m", { D: 0.0003 }],
  ["Flex · 0.15 mN m", { D: 0.00015 }],
  ["Flex · 0.60 mN m", { D: 0.0006 }],
  ["Pressure 2% forward", { cp: 0.02 }],
  ["Pressure 2% aft", { cp: -0.02 }],
  ["Flex + 2% forward", { D: 0.0003, cp: 0.02 }],
  ["Flex + moving pressure", { D: 0.0003, moving: true }],
];
