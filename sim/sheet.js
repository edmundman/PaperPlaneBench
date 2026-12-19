// Model coordinates [lateral, longitudinal, height, sheet u, sheet v] in metres.
// A crease is n.x = offset on the current stack. Its positive side moves.
const PI = Math.PI;
export const blank = (landscape = false) =>
  [
    landscape
      ? [
          [-0.1485, -0.105],
          [0.1485, -0.105],
          [0.1485, 0.105],
          [-0.1485, 0.105],
        ]
      : [
          [-0.105, -0.1485],
          [0.105, -0.1485],
          [0.105, 0.1485],
          [-0.105, 0.1485],
        ],
  ].map((poly) => poly.map(([x, y]) => [x, y, 0, x, y]));
export const area = (p) =>
  Math.abs(
    p.reduce((a, v, i) => {
      const w = p[(i + 1) % p.length];
      return a + v[3] * w[4] - v[4] * w[3];
    }, 0),
  ) / 2;
const dot = (p, n) => p[0] * n[0] + p[1] * n[1];
const distance = (p, a) => dot(p, a.n) - a.offset;
function split(p, a) {
  const left = [],
    right = [];
  for (let i = 0; i < p.length; i++) {
    const v = p[i],
      w = p[(i + 1) % p.length],
      d = distance(v, a),
      e = distance(w, a);
    if (d <= 1e-10) left.push(v);
    if (d >= -1e-10) right.push(v);
    if (d * e < 0 && Math.min(Math.abs(d), Math.abs(e)) > 1e-10) {
      const q = v.map((x, j) => x + (d / (d - e)) * (w[j] - x));
      left.push(q);
      right.push(q);
    }
  }
  return [left, right];
}
export function fold(sheet, a, t = 1) {
  if (a.type === "keel") {
    const h = a.height,
      hNose = a.noseHeight ?? h,
      th1 = ((86 * PI) / 180) * t,
      th2 = (a.angle * PI) / 180 * t;
    const c1 = Math.cos(th1),
      s1 = Math.sin(th1);
    const ys = sheet.flat().map((p) => p[1]);
    const y0 = Math.min(...ys),
      y1 = Math.max(...ys),
      dy = Math.max(1e-6, y1 - y0);
    // Wing-root crease line in the flat right half: x = hNose + slope * (y - y0)
    const slope = (h - hNose) / dy;
    const normLen = Math.hypot(1, slope);
    const out = [];
    for (const panel of sheet) {
      const [neg, pos] = split(panel, { n: [1, 0], offset: 0 });
      for (const [side, half] of [
        [-1, neg],
        [1, pos],
      ]) {
        if (half.length < 3) continue;
        // Crease line in flat half: side*x - slope*(y - y0) = hNose
        const line = {
          n: [side / normLen, -slope / normLen],
          offset: (hNose - slope * y0) / normLen,
        };
        const [inner, outer] = split(half, line);
        const valley = (p) => {
          const d = side * p[0];
          return [side * d * c1, p[1], -(h - d) * s1 + p[2], p[3], p[4]];
        };
        if (inner.length > 2) out.push(inner.map(valley));
        if (outer.length > 2) {
          // Exact 3D Rodrigues rotation of the outer wing around the folded 3D crease line!
          const P0 = [side * hNose * c1, y0, -(h - hNose) * s1];
          const P1 = [side * h * c1, y1, 0];
          const ax = [P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]];
          const axLen = Math.hypot(...ax);
          const u = ax.map((v) => v / axLen);
          // Rotate outer wing from 86° valley plane out to dihedral +th2 (+z up).
          const phi = side * (th1 - th2);
          const cp = Math.cos(phi),
            sp = Math.sin(phi);
          out.push(
            outer.map((p) => {
              const q = valley(p);
              const rx = q[0] - P0[0],
                ry = q[1] - P0[1],
                rz = q[2] - P0[2];
              const d = u[0] * rx + u[1] * ry + u[2] * rz;
              const cx = u[1] * rz - u[2] * ry,
                cy = u[2] * rx - u[0] * rz,
                cz = u[0] * ry - u[1] * rx;
              return [
                P0[0] + rx * cp + cx * sp + u[0] * d * (1 - cp),
                P0[1] + ry * cp + cy * sp + u[1] * d * (1 - cp),
                P0[2] + rz * cp + cz * sp + u[2] * d * (1 - cp),
                p[3],
                p[4],
              ];
            }),
          );
        }
      }
    }
    if (out.length < 2) throw Error("Keel misses sheet");
    return out;
  }
  const left = [],
    right = [],
    theta = ((a.angle * PI) / 180) * t;
  const c = Math.cos(theta),
    s = Math.sin(theta);
  const splits = [];
  let flatZ = true;
  let cutPts = [];
  for (const panel of sheet) {
    if (flatZ && panel.some((p) => Math.abs(p[2]) > 1e-9)) flatZ = false;
    if ((a.scope === "wings_only" || a.scope === "right_wing" || a.scope === "left_wing") && panel.length >= 3) {
      // Skip near-vertical keel walls (|nz| < 0.45), and optionally restrict to left/right wing!
      const e1x = panel[1][0] - panel[0][0], e1y = panel[1][1] - panel[0][1], e1z = panel[1][2] - panel[0][2];
      const e2x = panel[2][0] - panel[0][0], e2y = panel[2][1] - panel[0][1], e2z = panel[2][2] - panel[0][2];
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const nLen = Math.hypot(nx, ny, nz);
      const cx = panel.reduce((s, p) => s + p[0], 0) / panel.length;
      if (
        (nLen > 1e-12 && Math.abs(nz) / nLen < 0.45) ||
        (a.scope === "right_wing" && cx < 1e-5) ||
        (a.scope === "left_wing" && cx > -1e-5)
      ) {
        left.push(panel);
        continue;
      }
    }
    const [stay, move] = split(panel, a);
    if (stay.length > 2) left.push(stay);
    if (move.length > 2) {
      splits.push(move);
      for (const p of move)
        if (Math.abs(distance(p, a)) <= 1e-9) cutPts.push(p);
    }
  }
  if (!splits.length || !left.length) throw Error("Crease misses sheet");
  // If folding a 3D sloped surface (e.g. elevons or winglets on a tapered/dihedral wing),
  // rotate around the exact 3D intersection line on that surface via Rodrigues' formula!
  if (!flatZ && cutPts.length >= 2) {
    // Tangent direction in XY is (-a.n[1], a.n[0]); sort cut points along it to get exact 3D axis.
    const tx = -a.n[1],
      ty = a.n[0];
    cutPts.sort((p, q) => p[0] * tx + p[1] * ty - (q[0] * tx + q[1] * ty));
    const P0 = cutPts[0],
      P1 = cutPts[cutPts.length - 1];
    const ax = [P1[0] - P0[0], P1[1] - P0[1], P1[2] - P0[2]];
    const axLen = Math.hypot(...ax);
    if (axLen > 1e-9) {
      const u = ax.map((v) => v / axLen);
      // Right-hand rule around u = (-ny, nx, uz): rotating +n toward +z is -theta around u.
      const phi = -theta,
        cp = Math.cos(phi),
        sp = Math.sin(phi);
      for (const move of splits)
        right.push(
          move.map((p) => {
            const rx = p[0] - P0[0],
              ry = p[1] - P0[1],
              rz = p[2] - P0[2];
            const d = u[0] * rx + u[1] * ry + u[2] * rz;
            const cx = u[1] * rz - u[2] * ry,
              cy = u[2] * rx - u[0] * rz,
              cz = u[0] * ry - u[1] * rx;
            return [
              P0[0] + rx * cp + cx * sp + u[0] * d * (1 - cp),
              P0[1] + ry * cp + cy * sp + u[1] * d * (1 - cp),
              P0[2] + rz * cp + cz * sp + u[2] * d * (1 - cp),
              p[3],
              p[4],
            ];
          }),
        );
      return a.angle < 0 ? [...right, ...left] : [...left, ...right];
    }
  }
  for (const move of splits)
    right.push(
      move.map((p) => {
        const d = distance(p, a),
          dx = (c - 1) * d - s * p[2];
        return [
          p[0] + dx * a.n[0],
          p[1] + dx * a.n[1],
          Math.abs(a.angle) === 180 && t === 1 ? 0 : s * d + c * p[2],
          p[3],
          p[4],
        ];
      }),
    );
  if (Math.abs(a.angle) === 180 && t >= 0.5) right.reverse();
  return a.angle < 0 ? [...right, ...left] : [...left, ...right];
}
export function replay(actions, landscape = false) {
  const frames = [blank(landscape)];
  for (const a of actions) frames.push(fold(frames.at(-1), a));
  return frames;
}
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Sample whole-stack straight folds. Reject vanishing flaps, excessive fragmentation
// and mirrored partners whose first reflection would cross the symmetry plane.
export function generate(seed, budget = 24, options = {}) {
  if (!Number.isInteger(budget) || budget < 2 || budget > 24)
    throw Error("Fold budget must be 2–24");
  const random = rng(seed),
    sign = () => (random() < 0.5 ? -1 : 1);
  const initialChoice = random() < 0.65,
    mirror = options.mirror ?? initialChoice;
  const target = options.full
    ? budget
    : Math.min(budget, 3 + Math.floor(random() * (budget - 2)));
  const actions = [];
  let sheet = blank();
  const bends = Math.min(
    target,
    mirror
      ? 2 *
          (1 +
            Math.floor(
              random() * Math.min(4, Math.max(1, Math.floor(target / 4))),
            ))
      : 1 + Math.floor(random() * Math.min(6, target - 1)),
  );
  const flatLimit = target - bends;
  let failures = 0;
  while (actions.length < flatLimit && failures < 30) {
    const pair = mirror && actions.length + 1 < flatLimit && random() < 0.82;
    const turn = pair
      ? (random() - 0.5) * 2.55
      : mirror
        ? (sign() * PI) / 2
        : random() * PI * 2;
    const n = [Math.cos(turn), Math.sin(turn)],
      points = sheet.flat();
    const ds = points.map((p) => dot(p, n)),
      hi = Math.max(...ds),
      lo = Math.min(...ds);
    const min = pair
      ? Math.max(
          ...points.map((p) => p[1] * n[1]),
          ...points.map((p, i) => ds[i] - Math.abs(p[0]) / (2 * n[0])),
        )
      : lo;
    const depth = Math.min(
      (hi - lo) * (0.055 + random() * 0.3),
      hi - min - 0.0002,
    );
    failures++;
    if (depth < 0.007) continue;
    const offset = hi - depth,
      angle = 180 * sign();
    const step = [{ n, offset, angle }];
    if (pair) step.push({ n: [-n[0], n[1]], offset, angle });
    let next = sheet,
      ok = true;
    for (const a of step) {
      let moved = 0;
      for (const panel of next) {
        const [l, r] = split(panel, a);
        if (r.length >= 3) moved += area(r);
        if (
          r.length >= 3 &&
          l.length >= 3 &&
          Math.min(area(l), area(r)) < 0.0000008
        ) {
          ok = false;
          break;
        }
      }
      if (!ok || moved < 0.00018 || moved > 0.018) {
        ok = false;
        break;
      }
      next = fold(next, a);
      if (next.length > 100) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const coords = next.flat();
    if (
      [0, 1].some(
        (j) =>
          Math.max(...coords.map((p) => p[j])) -
            Math.min(...coords.map((p) => p[j])) <
          (j ? 0.099 : 0.079),
      )
    )
      continue;
    sheet = next;
    actions.push(...step);
    failures = 0;
  }
  // Parallel, outer-to-inner partial hinges keep the projected sheet single-valued.
  // Each side's target slopes span at most 76 degrees throughout motion.
  const az = mirror ? 0 : (random() - 0.5) * PI;
  const normal = [Math.cos(az), Math.sin(az)];
  const ds = sheet.flat().map((p) => dot(p, normal)),
    lo = Math.min(...ds),
    hi = Math.max(...ds),
    mid = mirror ? 0 : (hi + lo) / 2;
  const first = sign();
  function side(which, count) {
    const width = which > 0 ? hi - mid : mid - lo;
    count = Math.min(count, Math.floor(width / 0.008));
    const dir = sign();
    const uniform = random() < 0.5;
    const slopes = [0];
    for (let i = 1; i <= count; i++) {
      const mag = uniform
        ? dir * (10 + random() * 65)
        : sign() * (9 + random() * 28);
      slopes.push(Math.round(mag));
    }
    const result = [];
    for (let i = count; i > 0; i--) {
      const fraction = (i + (random() - 0.5) * 0.48) / (count + 1);
      result.push({
        n: normal.map((v) => v * which),
        offset: mid * which + width * fraction,
        angle: slopes[i] - slopes[i - 1],
      });
    }
    return result.filter((a) => Math.abs(a.angle) >= 3);
  }
  const one = side(first, Math.ceil(bends / 2));
  const two = mirror
    ? one.map((a) => ({ ...a, n: a.n.map((v) => -v) }))
    : side(-first, Math.floor(bends / 2));
  for (const a of [...one, ...two]) {
    if (actions.length >= budget) break;
    sheet = fold(sheet, a);
    actions.push(a);
  }
  return { seed, budget, mirror, actions, sheet };
}
export function measure(sheet) {
  const pts = sheet.flat();
  const dims = [0, 1, 2].map(
    (i) =>
      Math.max(...pts.map((p) => p[i])) - Math.min(...pts.map((p) => p[i])),
  );
  return {
    dims,
    area: sheet.reduce((s, p) => s + area(p), 0),
    panels: sheet.length,
  };
}
export function check(sheet) {
  const seen = new Map();
  let total = 0;
  for (const panel of sheet) {
    const m = area(panel);
    if (!(m > 1e-11)) throw Error("Degenerate face");
    total += m;
    for (const v of panel) {
      const key = [v[3], v[4]].map((x) => Math.round(x * 1e9)).join(",");
      const w = seen.get(key);
      if (w && Math.hypot(w[0] - v[0], w[1] - v[1], w[2] - v[2]) > 1e-7)
        throw Error("Seam gap");
      seen.set(key, v);
      for (const q of panel) {
        const error =
          Math.hypot(q[0] - v[0], q[1] - v[1], q[2] - v[2]) -
          Math.hypot(q[3] - v[3], q[4] - v[4]);
        if (!(Math.abs(error) < 1e-8)) throw Error("Panel stretched");
      }
    }
  }
  if (Math.abs(total - 0.06237) > 1e-9) throw Error("Material area lost");
}
export function candidate(seed, budget, mirror) {
  const design = generate(seed, budget, { mirror });
  const m = measure(design.sheet);
  if (m.dims[2] < 0.004 || design.sheet.some((p) => area(p) < 1e-8))
    return null;
  check(design.sheet);
  return { seed, mirror: design.mirror, count: design.actions.length, budget };
}
export function fingerprint(sheet) {
  return sheet
    .flat()
    .map((p) => p.map((x) => Math.round(x * 1e6)).join(","))
    .sort()
    .join(";");
}
export function documentFor(design) {
  return {
    version: 1,
    seed: design.seed,
    mirror: design.mirror,
    size_m: [0.21, 0.297],
    mass_kg: 0.0049896,
    convention:
      "Origin at sheet center. x right, y toward bottom, z up. Move the entire positive side of n·(x,y) = offset. Rotate the outward normal toward +z for positive angles. Offsets in m, angles in degrees.",
    actions: design.actions,
    panels: design.sheet.map((p) => ({
      xyz: p.map((v) => v.slice(0, 3)),
      material: p.map((v) => v.slice(3)),
    })),
  };
}
export function pattern(sheet) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">' +
    sheet
      .map(
        (p) =>
          '<polygon points="' +
          p
            .map((v) => 105 + 1000 * v[3] + "," + (148.5 + 1000 * v[4]))
            .join(" ") +
          '" fill="none" stroke="#235487" stroke-width=".25"/>',
      )
      .join("") +
    "</svg>"
  );
}
export function mesh(sheet) {
  return sheet
    .map(
      (p) =>
        p.map((v) => "v " + v.slice(0, 3).join(" ")).join("\n") +
        "\nf " +
        p.map((_, i) => i - p.length).join(" "),
    )
    .join("\n");
}
