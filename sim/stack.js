import { replay } from "./sheet.js";
function sweepLine(faces, x, y, offset) {
  const events = [];
  let minPos = 0,
    minNeg = 0;
  for (const face of faces) {
    const points = face.map(([u, v]) => [x * u + y * v - offset, x * v - y * u]);
    for (const [d] of points) {
      if (d > minPos) minPos = d;
      if (-d > minNeg) minNeg = -d;
    }
    if (
      Math.min(...points.map((p) => p[0])) >= -1e-9 ||
      Math.max(...points.map((p) => p[0])) <= 1e-9
    )
      continue;
    const hits = [];
    points.forEach(([d, p], i) => {
      const [e, q] = points[(i + 1) % points.length];
      if (Math.abs(d) < 1e-9) hits.push(p);
      if (d * e < 0) hits.push(p + (d / (d - e)) * (q - p));
    });
    if (hits.length >= 2)
      events.push(
        [Math.round(Math.min(...hits) * 1e8), 1],
        [Math.round(Math.max(...hits) * 1e8), -1],
      );
  }
  let count = 0,
    peak = 0;
  for (const [, s] of events.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    count += s;
    peak = Math.max(count, peak);
  }
  return { peak, minDepth: Math.min(minPos, minNeg), minPos, minNeg };
}
function keelLines(faces, a) {
  const h = a.height,
    hNose = a.noseHeight ?? h;
  const ys = faces.flat().map((p) => p[1]);
  const y0 = Math.min(...ys),
    y1 = Math.max(...ys),
    dy = Math.max(1e-6, y1 - y0);
  const slope = (h - hNose) / dy,
    normLen = Math.hypot(1, slope);
  const off = (hNose - slope * y0) / normLen;
  return [
    [1, 0, 0],
    [1 / normLen, -slope / normLen, off],
    [-1 / normLen, -slope / normLen, off],
  ];
}
// Sweep the material intervals that cross the hinge in the current folded stack.
// Ignore tangencies and shared endpoints. A previously folded edge alone is not a new bend.
export function creaseLayers(actions, landscape = false) {
  const states = replay(actions, landscape);
  return actions.map((a, k) => {
    if (a.type === "keel") {
      return Math.max(
        ...keelLines(states[k], a).map(
          ([x, y, off]) => sweepLine(states[k], x, y, off).peak,
        ),
      );
    }
    return sweepLine(states[k], a.n[0], a.n[1], a.offset).peak;
  });
}

// Audit physical foldability: peak crossing layers, flap depth, and bend-radius clearance.
export function foldAudit(
  actions,
  microns = 102,
  maxAllowed = 8,
  minAspect = 10,
  landscape = false,
) {
  const states = replay(actions, landscape);
  const t = microns * 1e-6;
  const perAction = actions.map((a, k) => {
    if (a.type === "keel") {
      const [l0, lp, lm] = keelLines(states[k], a);
      const c0 = sweepLine(states[k], ...l0);
      const cp = sweepLine(states[k], ...lp);
      const cm = sweepLine(states[k], ...lm);
      const layers = Math.max(c0.peak, cp.peak, cm.peak);
      const wingWidth = Math.min(cp.minPos, cm.minPos);
      const minDepth = Math.min(a.height, wingWidth);
      const stackThickness = layers * t;
      const required = Math.max(0.008, 6 * stackThickness);
      return {
        layers,
        minDepth,
        stackThickness,
        ratio: stackThickness > 0 ? minDepth / stackThickness : Infinity,
        ok: layers <= maxAllowed && a.height >= required && wingWidth >= 0.02,
      };
    }
    const { peak: layers, minDepth } = sweepLine(
      states[k],
      a.n[0],
      a.n[1],
      a.offset,
    );
    const stackThickness = layers * t;
    const isFlat = Math.abs(a.angle) === 180;
    // Turn-of-cloth clearance: a 180° fold needs flap depth >= minAspect * stack thickness.
    const required = Math.max(0.006, (isFlat ? minAspect : 6) * stackThickness);
    return {
      layers,
      minDepth,
      stackThickness,
      ratio: stackThickness > 0 ? minDepth / stackThickness : Infinity,
      ok: layers <= maxAllowed && minDepth >= required,
    };
  });
  const maxLayers = perAction.reduce((m, a) => Math.max(m, a.layers), 0);
  const minRatio = perAction.reduce((m, a) => Math.min(m, a.ratio), Infinity);
  return {
    maxLayers,
    minRatio,
    perAction,
    foldable: perAction.every((a) => a.ok),
  };
}
