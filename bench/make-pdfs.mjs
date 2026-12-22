// Generate 2-Page Ready-to-Print A4 Fold Guide PDFs for PaperPlaneBench Gallery
// Page 1: Exact 1:1 A4 (210x297 mm) numbered color-coded crease pattern
// Page 2: Step-by-step folding sequence (directions, angles, ply counts, shaping & print guide)
// Also writes docs/planes/shapes.json, the folded 3D shapes the site spins.
// Usage: node bench/make-pdfs.mjs [--shapes]   (--shapes writes only shapes.json)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPrintableSvg, describeFoldSteps } from "./export-svg.js";
import { replay } from "../sim/sheet.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "docs/planes");
fs.mkdirSync(outDir, { recursive: true });

const data = JSON.parse(fs.readFileSync(path.join(root, "bench/showcase.json"), "utf8"));
const entries = data.entries || [];

// Each model's strongest design, then a few examples from the showcase. The site links to these slugs.
const board = JSON.parse(fs.readFileSync(path.join(root, "bench/leaderboard.json"), "utf8"));
const COMPANY = { claude: "Claude", gpt: "GPT", gemini: "Gemini" };
const title = (id) => {
  const [family, ...rest] = id.split("-"), cap = (w) => w[0].toUpperCase() + w.slice(1);
  if (family === "gpt") return `GPT-${rest[0]} ${rest.slice(1).map(cap).join(" ")}`.trim();
  return family === "claude" ? `Claude ${cap(rest[0])} ${rest.slice(1).join(".")}` : `${COMPANY[family] ?? cap(family)} ${rest.map(cap).join(" ")}`;
};
const EXAMPLES = [
  { slug: "suzanne", title: "Suzanne", note: "Distance record, 2012", match: (e) => e.provider === "record" },
  { slug: "mach5", title: "Mach 5", note: "Based on the 88.3 m record plane", match: (e) => e.entry.name.startsWith("Mach 5") },
  { slug: "nakamura", title: "Nakamura Lock", note: "Traditional glider, approximate folds", match: (e) => e.entry.name === "Nakamura Lock" },
  { slug: "classic_dart", title: "Classic Dart", note: "The standard paper dart", match: (e) => e.entry.name === "Classic Dart" },
  { slug: "search_distance", title: "Search: thin paper", note: "Farthest average in the simulator", match: (e) => e.searchTrack === "humid_thin" },
  { slug: "search_hang", title: "Search: hang time", note: "Longest flight time in the simulator", match: (e) => e.searchTrack === "hang_time" },
  { slug: "horizon", title: "Horizon", note: "Best under the low ceiling", match: (e) => e.entry.name.startsWith("Horizon") },
  { slug: "apex100", title: "Apex-100", note: "Trained for distance", match: (e) => e.entry.name.startsWith("Apex-100") },
];
const GALLERY = [
  ...board.models.filter((m) => m.printable).map((m) => ({
    group: "models", slug: "model-" + m.model, title: title(m.model), score: m.printable.score,
    rec: { entry: m.printable.entry, tracks: m.printable.tracks, compositeScore: m.printable.score },
  })),
  ...EXAMPLES.map(({ match, ...x }) => ({ group: "examples", ...x, rec: entries.find((e) => e.ok && e.isReference && match(e)) })),
];

// Shaded isometric view of the folded sheet, the same projection as the arena's inspector.
function previewSvg(entry, yaw = 0.72, pitch = 0.52, w = 360, h = 220) {
  const faces = replay(entry.actions, Boolean(entry.landscape)).at(-1);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const proj = (p) => {
    const x1 = p[0] * cy - p[1] * sy, y1 = p[0] * sy + p[1] * cy, z1 = p[2] || 0;
    return [x1, y1 * sp - z1 * cp, y1 * cp + z1 * sp];
  };
  const pts = faces.flat().map(proj), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const span = Math.max(1e-4, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const sc = (Math.min(w, h) * 0.85) / span;
  const ox = w / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * sc, oy = h / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * sc;
  const accent = entry.color || "#6366f1";
  const polys = faces
    .map((f) => {
      const q = f.map(proj);
      const a = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], b = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
      const nz = Math.abs(a[0] * b[1] - a[1] * b[0]) / (Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) || 1);
      return { depth: q.reduce((s, p) => s + p[2], 0) / q.length, q, shade: Math.round(206 + 44 * nz) };
    })
    .sort((m, n) => m.depth - n.depth)
    .map(({ q, shade }) => `<polygon points="${q.map((p) => `${(ox + p[0] * sc).toFixed(1)},${(oy + p[1] * sc).toFixed(1)}`).join(" ")}" fill="rgb(${shade},${shade + 2},${shade + 6})" fill-opacity="0.94" stroke="${accent}" stroke-width="0.9" stroke-linejoin="round"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs><radialGradient id="g" cx="50%" cy="50%" r="60%"><stop offset="0%" stop-color="${accent}" stop-opacity="0.16"/><stop offset="100%" stop-color="#0f172a" stop-opacity="0"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>${polys}</svg>`;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// Part of convex polygon p inside convex polygon q (both counter-clockwise, 2D).
function clip(p, q) {
  for (let i = 0; i < q.length && p.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], out = [];
    const side = (r) => (b[0] - a[0]) * (r[1] - a[1]) - (b[1] - a[1]) * (r[0] - a[0]);
    p.forEach((c, k) => {
      const d = p[(k + 1) % p.length], sc = side(c), sd = side(d);
      if (sc >= 0) out.push(c);
      if (sc * sd < 0) out.push(c.map((v, j) => v + (sc / (sc - sd)) * (d[j] - v)));
    });
    p = out;
  }
  return p;
}
const area2 = (p) => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2;

// Folded faces in units of 0.05 mm, wound so the printed side is the front. The simulator stacks
// folded layers at the same height, listed bottom to top; each layer is set 0.2 mm below the one above.
function foldedShape(entry) {
  const faces = replay(entry.actions, Boolean(entry.landscape)).at(-1).map((f) => {
    const p = area2(f.map((v) => v.slice(3))) < 0 ? [...f].reverse() : f;
    let n = [0, 0, 0];
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      n = [n[0] + a[1] * b[2] - a[2] * b[1], n[1] + a[2] * b[0] - a[0] * b[2], n[2] + a[0] * b[1] - a[1] * b[0]];
    });
    const len = Math.hypot(...n) * (n[2] < 0 ? -1 : 1) || 1;
    const up = n.map((v) => v / len), flat = p.map((v) => [v[0], v[1]]);
    return { p, up, h: up.reduce((s, v, i) => s + v * p[0][i], 0), flat: area2(flat) < 0 ? flat.reverse() : flat, below: 0 };
  });
  for (let i = faces.length - 1; i >= 0; i--)
    for (let j = i + 1; j < faces.length; j++) {
      const a = faces[i], b = faces[j];
      const coplanar = Math.abs(a.h - b.h) < 2e-4 && a.up.reduce((s, v, k) => s + v * b.up[k], 0) > 0.9999;
      if (coplanar && area2(clip(a.flat, b.flat)) > 1e-8) a.below = Math.max(a.below, b.below + 1);
    }
  return { color: entry.color || "#6366f1", faces: faces.map(({ p, up, below }) => p.flatMap((v) => [0, 1, 2].map((k) => Math.round((v[k] - up[k] * below * 2e-4) * 20000)))) };
}
fs.writeFileSync(path.join(outDir, "shapes.json"), JSON.stringify(Object.fromEntries(GALLERY.filter((g) => g.rec).map((g) => [g.slug, foldedShape(g.rec.entry)]))) + "\n");
if (process.argv.includes("--shapes")) process.exit(0);

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  const alt = path.resolve(root, "../work/node_modules/playwright/index.mjs");
  ({ chromium } = await import(alt));
}

const browser = await chromium.launch({ args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();

  for (const item of GALLERY) {
    const { rec } = item;
    if (!rec?.entry) {
      console.warn("Missing gallery entry:", item.slug);
      continue;
    }
    const e = rec.entry;
    const svgScreen = buildPrintableSvg(e, { labels: true, forPrint: false });
    const svgPrint = buildPrintableSvg(e, { labels: true, forPrint: true });
    fs.writeFileSync(path.join(outDir, `${item.slug}-A4.svg`), svgScreen);

    const preview = previewSvg(e);
    fs.writeFileSync(path.join(outDir, `${item.slug}-3d.svg`), preview);
    const steps = describeFoldSteps(e);
    const sh = e.shaping || {};
    const land = Boolean(e.landscape);

    const stepsHtml = steps
      .map(
        (s) => `
      <div class="step">
        <span class="num" style="border-color:${s.color};color:${s.color}">${s.step}</span>
        <div class="body">
          <div class="stitle">
            <strong>${esc(s.title)}</strong>
            <span class="lineChip" style="border-bottom:2px ${s.dashed ? "dashed" : "solid"} ${s.color};color:${s.color}">${s.dashed ? "Dashed · DOWN" : "Solid · UP"}</span>
          </div>
          <div class="sdetail">${esc(s.detail)}</div>
        </div>
      </div>`,
      )
      .join("");

    const wr = rec.tracks?.wr_distance ? `${rec.tracks.wr_distance.meanDist} m` : "—";
    const cr = rec.tracks?.cruiser ? `${rec.tracks.cruiser.meanDist} m` : "—";
    const ht = rec.tracks?.hang_time ? `${rec.tracks.hang_time.meanDur} s` : "—";

    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111827; background: #fff; }
  .sheet { width: 210mm; height: 297mm; page-break-after: always; overflow: hidden; }
  .sheet svg { width: 210mm; height: 297mm; display: block; }
  .guide { width: 210mm; min-height: 297mm; padding: 14mm 15mm; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5px solid #e5e7eb; padding-bottom: 10px; margin-bottom: 14px; }
  .top h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
  .top p { margin: 4px 0 0; font-size: 12px; color: #4b5563; }
  .badge { font: 700 11px ui-monospace, monospace; background: #fff7ed; color: #ea580c; border: 1px solid #fed7aa; padding: 4px 8px; border-radius: 6px; }
  .heroRow { display: grid; grid-template-columns: 1.2fr 1fr; gap: 14px; margin-bottom: 16px; align-items: center; }
  .previewBox { border: 1px solid #e5e7eb; border-radius: 10px; padding: 10px; background: #f9fafb; text-align: center; }
  .previewBox svg { width: 100%; height: 145px; object-fit: contain; }
  .metaBox { border: 1px solid #e5e7eb; border-radius: 10px; padding: 11px 13px; font-size: 11.5px; line-height: 1.65; }
  .metaBox b { color: #111827; }
  .metaBox .row { display: flex; justify-content: space-between; border-bottom: 1px dashed #f1f5f9; padding: 2px 0; }
  .metaBox .row:last-child { border-bottom: none; }
  h2 { font-size: 14px; margin: 14px 0 8px; color: #111827; }
  .note { font-size: 11px; color: #4b5563; margin: 0 0 10px; line-height: 1.5; }
  .steps { display: flex; flex-direction: column; gap: 7px; }
  .step { display: flex; align-items: flex-start; gap: 10px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 7px 10px; background: #fff; }
  .num { width: 22px; height: 22px; border-radius: 50%; border: 2px solid; display: flex; align-items: center; justify-content: center; font: 700 11px ui-monospace, monospace; flex-shrink: 0; margin-top: 1px; }
  .body { flex: 1; }
  .stitle { display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
  .lineChip { font: 700 10px ui-monospace, monospace; padding-bottom: 1px; }
  .sdetail { font-size: 11px; color: #4b5563; margin-top: 2px; }
  .tips { margin-top: 14px; border: 1px solid #e5e7eb; background: #f8fafc; border-radius: 8px; padding: 10px 12px; font-size: 11px; color: #334155; line-height: 1.55; }
  .tips strong { color: #0f172a; }
</style>
</head>
<body>
  <div class="sheet">${svgPrint}</div>
  <div class="guide">
    <div class="top">
      <div>
        <h1>${esc(item.title)}</h1>
        <p>${item.group === "models" ? `“${esc(e.name)}” · ` : `${esc(item.note)} · `}PaperPlaneBench folding guide</p>
      </div>
      <div class="badge">Score ${(rec.compositeScore || 0).toFixed(1)}/100</div>
    </div>

    <div class="heroRow">
      <div class="previewBox">${preview}</div>
      <div class="metaBox">
        <div class="row"><span>Orientation</span><b>${land ? "Landscape (297 × 210 mm)" : "Portrait (210 × 297 mm)"}</b></div>
        <div class="row"><span>Folds / Thickest point</span><b>${steps.length} folds · ${e.maxLayers || "?"} layers</b></div>
        <div class="row"><span>Standard throw</span><b>${cr}</b></div>
        <div class="row"><span>Distance throw</span><b>${wr}</b></div>
        <div class="row"><span>Flight time</span><b>${ht}</b></div>
        <div class="row"><span>Wing Shaping</span><b>Camber ${sh.camber ?? 0}° · Reflex ${(sh.reflex ?? 0) >= 0 ? "+" : ""}${sh.reflex ?? 0}°</b></div>
        <div class="row"><span>Spine Tape</span><b>${sh.sealed ? "30 mm tape along nose spine" : "None required"}</b></div>
      </div>
    </div>

    <h2>Step-by-Step Fold Sequence</h2>
    <p class="note">
      Print <strong>Page 1</strong> at <strong>100% Actual Size</strong> (Portrait A4, zero margins — verify the 50 mm scale bar).
      Start printed side UP with <strong>↑ NOSE</strong> pointing away from you${land ? " (rotate the printed sheet 90° sideways so ↑ NOSE points away)" : ""}.
      <strong>Solid lines</strong> fold UP toward you (valley fold); <strong>dashed lines</strong> fold DOWN underneath (mountain fold).
      Pinch-grip the keel at the magenta <strong>CG / GRIP</strong> crosshair.
    </p>
    <div class="steps">${stepsHtml}</div>

    <div class="tips">
      <strong>Post-Fold Tuning:</strong> Gently curve the wings for <strong>${sh.camber ?? 0}° camber</strong> and set the trailing-edge lip to <strong>${(sh.reflex ?? 0) >= 0 ? "+" : ""}${sh.reflex ?? 0}° reflex</strong> to trim pitch stability.
      ${sh.sealed ? "Apply a 30 mm strip of tape across the top of the spine near the nose to keep the fuselage closed at high launch speed." : ""}
    </div>
  </div>
</body>
</html>`;

    await page.setContent(html, { waitUntil: "load" });
    const pdfPath = path.join(outDir, `${item.slug}.pdf`);
    await page.pdf({
      path: pdfPath,
      format: "A4",
      printBackground: true,
      margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
    });
    console.log(`Generated ${item.slug}.pdf + ${item.slug}-A4.svg (${steps.length} steps)`);
  }
  // The site's gallery is built from this list.
  fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(GALLERY.filter((g) => g.rec).map(({ rec, ...g }) => ({ ...g, name: rec.entry.name, folds: describeFoldSteps(rec.entry).length })), null, 1) + "\n");
} finally {
  await browser.close();
}
