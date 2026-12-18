export const rad = Math.PI / 180,
  defaults = [22.5, 26, 6, 6];
export const names = [
  "A4 sheet",
  "Center crease",
  "Corners",
  "Nose",
  "Spine",
  "Wings",
];
export const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
// Each point carries [current lateral, longitudinal, material lateral, material longitudinal] in metres.
function cut(poly, k, outer, cross) {
  const out = [],
    dist = (p) => (cross ? cross - p[1] : p[0] - k * p[1]) * (outer ? 1 : -1);
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length],
      a = dist(p),
      b = dist(q);
    if (a >= -1e-10) out.push(p);
    if (a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > 1e-10)
      out.push(p.map((x, j) => x + ((q[j] - x) * a) / (a - b)));
  });
  return out;
}
// Rotate around the line x=k*z in the horizontal plane.
function hinge([x, y, z], k, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    l = Math.hypot(1, k),
    r = (x - k * z) / l;
  const dx = (r * (c - 1) - y * s) / l;
  return [x + dx, r * s + y * c, z - k * dx];
}
function tuck([x, y, z], crease, a) {
  const r = crease - z;
  return [
    x,
    y * Math.cos(a) + r * Math.sin(a),
    crease - r * Math.cos(a) + y * Math.sin(a),
  ];
}
export function panels([nose, h, dih, , fold = 0, extra = 0], t = 5) {
  const cross = fold / 1000;
  const ks = [1, Math.tan(nose * rad), 0, h / 297];
  let layers = [
    {
      poly: [
        [0, 0],
        [0.105, 0],
        [0.105, 0.297],
        [0, 0.297],
      ].map((p) => p.concat(p)),
      bits: [],
    },
  ];
  for (const [i, k] of ks.entries()) {
    const axis = i === 1 ? cross : i === 2 ? extra / 1000 : 0;
    if (i === 2 && !extra) {
      for (const l of layers) l.bits.push(false);
      continue;
    }
    const split = (outer) =>
      layers
        .map(({ poly, bits }) => {
          const piece = cut(poly, k, outer, axis);
          return {
            bits: [...bits, outer],
            poly: piece.map((p) => {
              if (!outer || i === 3) return p;
              const [x, , z] = axis
                ? tuck([p[0], 0, p[1]], axis, Math.PI)
                : hinge([p[0], 0, p[1]], k, Math.PI);
              return [x, z, p[2], p[3]];
            }),
          };
        })
        .filter((l) => l.poly.length > 2);
    layers = [...split(false), ...split(true).reverse()];
  }
  return [-1, 1].flatMap((side) =>
    layers.map(({ bits: [corner, nose, tucked, wing], poly }) => {
      const points = poly.map(([, , u, v]) => {
        let p = [u, 0, v];
        if (corner) p = hinge(p, 1, Math.PI * ease(t - 1));
        if (nose)
          p = cross
            ? tuck(p, cross, Math.PI * ease((t - 2) * (extra ? 2 : 1)))
            : hinge(p, ks[1], Math.PI * ease((t - 2) * (extra ? 2 : 1)));
        if (tucked) p = tuck(p, extra / 1000, Math.PI * ease(2 * (t - 2.5)));
        if (wing) p = hinge(p, ks[3], (dih - 90) * rad * ease(t - 4));
        p = hinge(
          p,
          0,
          Math.PI *
            (0.5 * ease(t - 3) +
              (side === 1 ? Math.sin(Math.PI * clamp(t)) ** 2 : 0)),
        );
        return [side * p[0], p[1], p[2]];
      });
      return {
        side,
        tucked,
        corner,
        nose,
        wing,
        points,
        material: poly.map(([, , u, v]) => [side * u, v]),
        flat: poly.map(([x, z]) => [x, z]),
      };
    }),
  );
}
export function aero([s, h, d, a]) {
  const k = Math.tan(s * rad),
    c = Math.cos(d * rad);
  const area = (210 * 297 - 105 ** 2 / k - h * 297) * 1e-6 * c,
    span = 2 * (105 - (h * 105) / (297 * k)) * 0.001 * c;
  const ar = span ** 2 / area,
    cl = ((2 * Math.PI * ar) / (ar + 2)) * a * rad;
  const cd =
    0.022 +
    0.000035 * (h - 23) ** 2 +
    0.00012 * (d - 5) ** 2 +
    0.00009 * (s - 24) ** 2 +
    cl ** 2 / (Math.PI * 0.72 * ar);
  return { area, span, cl, cd };
}
export function flight(design, speed = 8, theta = 8, dt = 0.01) {
  const { area, cl, cd } = aero(design);
  let x = 0,
    y = 1.6,
    t = 0,
    u = speed * Math.cos(theta * rad),
    v = speed * Math.sin(theta * rad);
  const path = [];
  while (true) {
    path.push({ x, y, t, u, v });
    if (y < 1e-9 || t >= 6 - 1e-9) break;
    const q = (0.5 * 1.225 * area * Math.hypot(u, v)) / 0.0049896;
    const step = v < 0 ? Math.min(dt, -y / v) : dt;
    x += u * step;
    y += v * step;
    t += step;
    [u, v] = [
      u - q * (cd * u + cl * v) * step,
      v + (q * (cl * u - cd * v) - 9.81) * step,
    ];
  }
  return path;
}
export function recipe(d) {
  return [
    "Start with one A4 sheet, short edge at the top.",
    "Fold lengthwise in half, then reopen.",
    "Bring both top corners to the center crease.",
    (d[4]
      ? "Fold the tip back across the sheet, " + d[4] + " mm below the nose."
      : "Fold both sides inward along lines " +
        d[0] +
        "° from the center, starting at the nose.") +
      (d[5]
        ? " Then fold the entire nose back across the stack on a line " +
          (297 - d[5]) +
          " mm from the tail."
        : ""),
    "Close the center fold with the flaps inside.",
    (d[5] || d[4]
      ? "Fold each wing from " +
        ((d[1] * (d[5] || d[4])) / 297).toFixed(1) +
        " mm off center at the front edge to a mark "
      : "Fold each wing from the nose to a mark ") +
      d[1] +
      " mm from the center at the tail. Open to " +
      d[2] +
      "° above horizontal.",
  ];
}
export function foldFile(d) {
  const vertices_coords = [],
    edges_vertices = [],
    faces_vertices = [],
    edges_assignment = [];
  for (const l of panels(d)) {
    const face = l.material.map((p) => {
      let i = vertices_coords.findIndex(
        (q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9,
      );
      if (i < 0) i = vertices_coords.push(p) - 1;
      return i;
    });
    if (l.side < 0) face.reverse();
    faces_vertices.push(face);
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length],
        edge = [a, b].sort((a, b) => a - b);
      const idx = edges_vertices.findIndex(
        (e) => e[0] === edge[0] && e[1] === edge[1],
      );
      if (idx < 0) {
        edges_vertices.push(edge);
        edges_assignment.push("B");
      } else edges_assignment[idx] = "U";
    });
  }
  return {
    file_spec: 1.2,
    file_creator: "OrigamiRL",
    frame_classes: ["creasePattern"],
    frame_unit: "m",
    vertices_coords,
    edges_vertices,
    edges_assignment,
    faces_vertices,
  };
}
// A true-size A4 crease guide. Classify creases by the first stage where their panels diverge.
export function guide(d) {
  const { edges_vertices, vertices_coords, edges_assignment } = foldFile(d);
  const colors = ["#8291a3", "#1767ac", "#e55116", "#13816f", "#8441d7"];
  const paths = edges_vertices
    .map(([a, b], i) => {
      if (edges_assignment[i] === "B") return "";
      const [u, v] = vertices_coords[a],
        [s, t] = vertices_coords[b];
      const x = Math.abs((u + s) / 2),
        z = (v + t) / 2;
      const first = Math.abs(x - z) < 1e-9;
      const second = d[4]
        ? Math.abs(Math.max(x, z) - d[4] / 1000) < 1e-9
        : Math.abs(Math.min(x, z) - Math.max(x, z) * Math.tan(d[0] * rad)) <
          1e-9;
      const m = Math.min(x, z),
        M = Math.max(x, z),
        k = Math.tan(d[0] * rad);
      const after = d[4]
        ? Math.max(M, (2 * d[4]) / 1000 - M)
        : M + (2 * k * Math.max(0, m - k * M)) / (1 + k * k);
      const index =
        x < 1e-9
          ? 0
          : first
            ? 1
            : second
              ? 2
              : d[5] && Math.abs(after - d[5] / 1000) < 1e-9
                ? 4
                : 3;
      return (
        '<path d="M' +
        (105 + 1000 * u) +
        " " +
        1000 * v +
        " L" +
        (105 + 1000 * s) +
        " " +
        1000 * t +
        '" stroke="' +
        colors[index] +
        '" stroke-dasharray="' +
        (index === 3 ? "3 1" : index === 0 ? "1 1" : "none") +
        '"/>'
      );
    })
    .join("");
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297"><rect width="210" height="297" fill="white"/><g fill="none" stroke-width=".3">' +
    paths +
    '</g><g font-family="sans-serif" font-size="3.3"><text x="6" y="246" font-weight="bold">OrigamiRL / A4 plane</text>' +
    [
      "1  Crease center and reopen",
      "2  Fold corners to center",
      d[4]
        ? "3  Fold tip back at " + d[4] + " mm"
        : "3  Fold nose at " + d[0] + "°",
      ...(d[5] ? ["3b  Tuck " + (297 - d[5]) + " mm from tail"] : []),
      "4  Close center fold",
      "5  Wing marks " +
        ((d[1] * (d[5] || d[4] || 0)) / 297).toFixed(1) +
        " / " +
        d[1] +
        " mm",
      "6  Raise wings to " + d[2] + "°",
    ]
      .map(
        (v, i) =>
          '<text x="6" y="' +
          (251 + 4.7 * i) +
          '" fill="' +
          colors[(d[5] ? [0, 1, 2, 4, 0, 3, 3] : [0, 1, 2, 0, 3, 3])[i]] +
          '">' +
          v +
          "</text>",
      )
      .join("") +
    '<path d="M6 286h50m-50 -1v2m50 -2v2" stroke="black" stroke-width=".3"/><text x="6" y="291">50 mm · print at 100%</text></g></svg>'
  );
}
