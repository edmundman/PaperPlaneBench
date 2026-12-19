// Printable 1:1 A4 Crease-Pattern SVG & Step-by-Step Fold Guide Builder (Pure ESM — Node & Browser)
import { replay } from "../sim/sheet.js";
import { creaseLayers } from "../sim/stack.js";
import { airframe } from "../sim/airframe.js";

export const FOLD_INK = ["#1368a9", "#d04523", "#087e68", "#7936aa", "#a1630a", "#373760"];

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// Intersect each fold hinge with the current stack and pull segments back to A4 material mm
export function traceCreases(actions, landscape = false) {
  const frames = replay(actions, landscape);
  const cx = landscape ? 148.5 : 105;
  const cy = landscape ? 105 : 148.5;
  const linePaths = (polys, n, offset) => {
    const paths = [];
    for (const poly of polys) {
      const d = poly.map((p) => p[0] * n[0] + p[1] * n[1] - offset);
      if (Math.min(...d) >= -1e-10 || Math.max(...d) <= 1e-10) continue;
      const hits = [];
      poly.forEach((p, k) => {
        const j = (k + 1) % poly.length;
        const q = poly[j];
        if (Math.abs(d[k]) <= 1e-10 || (d[k] * d[j] < 0 && Math.abs(d[j]) > 1e-10)) {
          const t = Math.abs(d[k]) <= 1e-10 ? 0 : d[k] / (d[k] - d[j]);
          hits.push([
            +(cx + 1000 * (p[3] + (q[3] - p[3]) * t)).toFixed(2),
            +(cy + 1000 * (p[4] + (q[4] - p[4]) * t)).toFixed(2),
          ]);
        }
      });
      if (hits.length >= 2) paths.push([hits[0], hits.at(-1)]);
    }
    return paths;
  };
  return actions.map((a, i) => {
    if (a.type === "keel") {
      const h = a.height;
      const hNose = a.noseHeight ?? h;
      const ys = frames[i].flat().map((p) => p[1]);
      const y0 = Math.min(...ys);
      const y1 = Math.max(...ys);
      const dy = Math.max(1e-6, y1 - y0);
      const slope = (h - hNose) / dy;
      const normLen = Math.hypot(1, slope);
      const off = (hNose - slope * y0) / normLen;
      return {
        paths: [
          ...linePaths(frames[i], [1, 0], 0),
          ...linePaths(frames[i], [1 / normLen, -slope / normLen], off),
          ...linePaths(frames[i], [-1 / normLen, -slope / normLen], off),
        ],
        angle: a.angle,
        type: "keel",
        i,
      };
    }
    return { paths: linePaths(frames[i], a.n, a.offset), angle: a.angle, type: "fold", i };
  });
}

// Human-readable step-by-step instructions matching the numbered badges on the A4 sheet
export function describeFoldSteps(entry) {
  const actions = Array.isArray(entry.actions) ? entry.actions : [];
  const land = Boolean(entry.landscape);
  let layers = [];
  try {
    layers = creaseLayers(actions, land);
  } catch {
    layers = actions.map(() => "?");
  }
  return actions.map((a, i) => {
    const color = FOLD_INK[i % FOLD_INK.length];
    const ply = layers[i] ?? "?";
    if (a.type === "keel") {
      const hmm = Math.round((a.height || 0) * 1000);
      const nmm = Math.round((a.noseHeight ?? a.height ?? 0) * 1000);
      const taper = nmm < hmm ? ` (tapered to ${nmm} mm at nose)` : "";
      const dir = a.angle >= 0 ? "UP (valley)" : "DOWN (mountain)";
      const deg = Math.abs(a.angle).toFixed(1).replace(/\.0$/, "");
      return {
        step: i + 1,
        color,
        dashed: a.angle < 0,
        title: `Center keel (${hmm} mm${taper})`,
        detail: `Fold sheet in half along centerline, then fold wings ${dir} ${deg}° · ${ply} ply`,
      };
    }
    const side = [
      a.n[1] < -0.12 ? "top" : a.n[1] > 0.12 ? "bottom" : "",
      a.n[0] < -0.12 ? "left" : a.n[0] > 0.12 ? "right" : "",
    ]
      .filter(Boolean)
      .join(" ") || "panel";
    const scopeNote =
      a.scope === "wings_only"
        ? " (wings only)"
        : a.scope === "left_wing"
          ? " (left wing only)"
          : a.scope === "right_wing"
            ? " (right wing only)"
            : "";
    const dir = a.angle >= 0 ? "UP (valley — solid line)" : "DOWN (mountain — dashed line)";
    const deg = Math.abs(a.angle).toFixed(1).replace(/\.0$/, "");
    return {
      step: i + 1,
      color,
      dashed: a.angle < 0,
      title: `Fold ${side}${scopeNote}`,
      detail: `Fold ${dir} ${deg}° · ${ply} ply`,
    };
  });
}

export function buildPrintableSvg(entry, opts = {}) {
  const { labels = true, forPrint = false } = opts;
  const land = Boolean(entry.landscape);
  const W = land ? 297 : 210;
  const H = land ? 210 : 297;
  const title = esc(entry.name || "PaperPlaneBench Design");
  const actions = Array.isArray(entry.actions) ? entry.actions : [];
  const steps = actions.length ? traceCreases(actions, land) : [];

  const marks = [];
  const used = [];
  const angles = steps
    .filter((s) => Math.abs(s.angle) < 180)
    .map((s) => `${s.i + 1} / ${Math.abs(s.angle).toFixed(1).replace(/\.0$/, "")}°`)
    .join("  ·  ");

  const lines = steps
    .map(({ paths, angle, i }) => {
      const c = FOLD_INK[i % FOLD_INK.length];
      if (labels && paths.length) {
        const choices = paths
          .map(([a, b]) => ({ a, b, l: Math.hypot(a[0] - b[0], a[1] - b[1]) }))
          .sort((a, b) => b.l - a.l);
        loop: for (const { a, b } of choices) {
          for (const t of [0.5, 0.3, 0.7, 0.18, 0.82, 0.08, 0.92]) {
            const x = a[0] + (b[0] - a[0]) * t;
            const y = a[1] + (b[1] - a[1]) * t;
            if (x < 9 || x > W - 9 || y < 12 || y > H - 15) continue;
            if (used.some(([u, v]) => Math.hypot(u - x, v - y) < 6.5)) continue;
            used.push([x, y]);
            marks.push(
              `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><circle r="2.5" fill="#ffffff" stroke="${c}" stroke-width="0.35"/><text y="0.95" font-size="2.7" text-anchor="middle" fill="${c}">${i + 1}</text></g>`,
            );
            break loop;
          }
        }
      }
      const d = paths.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join(" ");
      return `<path stroke="${c}" stroke-width="0.38" stroke-dasharray="${angle < 0 ? "2.4 1.2" : "none"}" d="${d}"/>`;
    })
    .join("\n  ");

  // True CG / Grip crosshair along centerline
  let cgMark = "";
  if (labels && actions.length) {
    try {
      const b = airframe(entry);
      const cgX = land ? 148.5 : 105;
      const cgY = (land ? 105 : 148.5) - 1000 * b.cg[0];
      if (cgY > 14 && cgY < H - 16) {
        cgMark = `<g stroke="#c026d3" fill="none" stroke-width="0.38"><circle cx="${cgX.toFixed(1)}" cy="${cgY.toFixed(1)}" r="2.8"/><path d="M${(cgX - 4.4).toFixed(1)} ${cgY.toFixed(1)}h8.8M${cgX.toFixed(1)} ${(cgY - 4.4).toFixed(1)}v8.8"/></g><text x="${(cgX + 4.8).toFixed(1)}" y="${(cgY + 1).toFixed(1)}" font-size="2.6" fill="#c026d3" stroke="#ffffff" stroke-width="0.9" paint-order="stroke">CG / GRIP</text>`;
      }
    } catch {}
  }

  const sh = entry.shaping || {};
  const camStr = `${(sh.camber ?? 0) >= 0 ? "+" : ""}${sh.camber ?? 0}°`;
  const refStr = `${(sh.reflex ?? 0) >= 0 ? "+" : ""}${sh.reflex ?? 0}°`;
  const shapeHint = `  ·  Shape: ${camStr} cam, ${refStr} ref${sh.sealed ? ", 30mm tape" : ""}`;
  const inner = `
  <rect x="0.2" y="0.2" width="${W - 0.4}" height="${H - 0.4}" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.3"/>
  <g fill="none">${lines}</g>
  ${
    labels
      ? marks.join("\n  ") +
        cgMark +
        `<g fill="#1e293b" font-size="3.1">
    <text x="7" y="8.5">↑ NOSE  /  ${title}${land ? " (Landscape)" : ""}</text>
    ${angles ? `<text x="${W - 7}" y="8.5" text-anchor="end" font-size="2.6" stroke="#ffffff" stroke-width="1.1" paint-order="stroke">Bends: ${angles}</text>` : ""}
    <path d="M8 ${H - 9}h50m-50 -1.3v2.6m50 -2.6v2.6" stroke="#1e293b" stroke-width="0.35" fill="none"/>
    <text x="61" y="${H - 8}" font-size="2.7">50 mm scale check  /  A4 100%${shapeHint}</text>
    <text x="${W - 7}" y="${H - 8}" text-anchor="end" font-size="2.7">Solid = fold UP  ·  Dashed = fold DOWN</text>
  </g>`
      : ""
  }`;

  if (land && forPrint) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297" font-family="Arial,sans-serif" font-weight="bold">
  <g transform="translate(210,0) rotate(90)">${inner}</g>
</svg>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="Arial,sans-serif" font-weight="bold">${inner}
</svg>`;
}
