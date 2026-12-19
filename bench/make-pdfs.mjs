// Generate 2-Page Ready-to-Print A4 Fold Guide PDFs for PaperPlaneBench Gallery
// Page 1: Exact 1:1 A4 (210x297 mm) numbered color-coded crease pattern
// Page 2: Step-by-step folding sequence (directions, angles, ply counts, shaping & print guide)
// Usage: node bench/make-pdfs.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPrintableSvg, describeFoldSteps } from "./export-svg.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "docs/planes");
fs.mkdirSync(outDir, { recursive: true });

const data = JSON.parse(fs.readFileSync(path.join(root, "bench/results.json"), "utf8"));
const entries = data.entries || [];

const GALLERY = [
  { slug: "bolt6", match: (e) => e.entry?.name === "Bolt 6" },
  { slug: "floater", match: (e) => e.entry?.name?.includes("Triple-Tuck Landscape") },
  { slug: "apex_delta", match: (e) => e.entry?.name === "Apex-Delta All-Rounder" },
  { slug: "broad_glider", match: (e) => e.entry?.name?.includes("Broad Glider") },
  { slug: "apex100", match: (e) => e.entry?.name?.includes("Apex-100") },
  { slug: "horizon", match: (e) => e.entry?.name?.includes("Horizon") },
];

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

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
    const rec = entries.find(item.match);
    if (!rec?.entry) {
      console.warn("Missing gallery entry:", item.slug);
      continue;
    }
    const e = rec.entry;
    const svgScreen = buildPrintableSvg(e, { labels: true, forPrint: false });
    const svgPrint = buildPrintableSvg(e, { labels: true, forPrint: true });
    fs.writeFileSync(path.join(outDir, `${item.slug}-A4.svg`), svgScreen);

    const previewPath = path.join(outDir, `${item.slug}-3d.svg`);
    const previewSvg = fs.existsSync(previewPath) ? fs.readFileSync(previewPath, "utf8") : "";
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
        <h1>${esc(e.name)}</h1>
        <p>Designed by <strong>${esc(rec.model)}</strong> (${esc(rec.mode)}) · PaperPlaneBench 1:1 A4 Folding Guide</p>
      </div>
      <div class="badge">Score ${(rec.compositeScore || 0).toFixed(1)}/100</div>
    </div>

    <div class="heroRow">
      <div class="previewBox">${previewSvg}</div>
      <div class="metaBox">
        <div class="row"><span>Orientation</span><b>${land ? "Landscape (297 × 210 mm)" : "Portrait (210 × 297 mm)"}</b></div>
        <div class="row"><span>Total Folds / Max Ply</span><b>${steps.length} folds · ${e.maxLayers || "?"} ply</b></div>
        <div class="row"><span>Cruiser / WR / Hang</span><b>${cr} · ${wr} · ${ht}</b></div>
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
} finally {
  await browser.close();
}
