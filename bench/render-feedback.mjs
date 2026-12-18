// 3-View Multimodal Visual Feedback Renderer (Crease Pattern + 3D Folded View + Trajectory)
// Produces a compact SVG (or PNG data URL via Playwright when --vision is enabled) for MLLMs.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { replay } from "../sim/sheet.js";
import { TRACKS } from "./judge.js";

const INK = ["#e11d48", "#2563eb", "#059669", "#d97706", "#7c3aed", "#0891b2"];

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

/**
 * Render a 900x320 3-panel SVG feedback image for a judged plane:
 *   Panel 1: Flat A4 crease pattern
 *   Panel 2: 3D isometric folded plane
 *   Panel 3: Side-view flight trajectory (distance x vs altitude z)
 */
export function buildFeedbackSvg(entry, trackResult) {
  const land = Boolean(entry.landscape);
  const W = land ? 0.297 : 0.21;
  const H = land ? 0.21 : 0.297;

  // Panel 1: Crease pattern inside [20..280, 45..295]
  const p1Scale = Math.min(230 / W, 230 / H);
  const p1Cx = 150, p1Cy = 172;
  const sheet = Array.isArray(entry.actions) ? replay(entry.actions, land).at(-1) : [];
  const p1Lines = sheet
    .map((face) => {
      const pts = face.map((v) => `${(p1Cx + v[3] * p1Scale).toFixed(1)},${(p1Cy + v[4] * p1Scale).toFixed(1)}`).join(" ");
      return `<polygon points="${pts}" fill="none" stroke="#2563eb" stroke-width="1.1"/>`;
    })
    .join("");

  // Panel 2: Isometric 3D projection of folded faces inside [310..590, 45..295]
  const yaw = 0.72, pitch = 0.55;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const proj = (p) => {
    const x1 = p[0] * cy - p[1] * sy;
    const y1 = p[0] * sy + p[1] * cy;
    const z1 = p[2] || 0;
    const y2 = y1 * sp - z1 * cp;
    return [x1, y2, y1 * cp + z1 * sp];
  };
  const allP = sheet.flat().map(proj);
  const xs = allP.map((p) => p[0]), ys = allP.map((p) => p[1]);
  const span = Math.max(1e-4, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const p2Scale = 200 / span;
  const p2Cx = 450 - ((Math.max(...xs) + Math.min(...xs)) / 2) * p2Scale;
  const p2Cy = 175 - ((Math.max(...ys) + Math.min(...ys)) / 2) * p2Scale;
  const faces = sheet
    .map((face) => {
      const pts = face.map(proj);
      const depth = pts.reduce((a, p) => a + p[2], 0) / pts.length;
      const poly = pts.map((p) => `${(p2Cx + p[0] * p2Scale).toFixed(1)},${(p2Cy + p[1] * p2Scale).toFixed(1)}`).join(" ");
      return { depth, poly };
    })
    .sort((a, b) => a.depth - b.depth)
    .map((f) => `<polygon points="${f.poly}" fill="#e2e8f0" fill-opacity="0.82" stroke="#334155" stroke-width="0.9"/>`)
    .join("");

  // Panel 3: Flight trajectory inside [615..880, 55..275]
  const pts = trackResult?.samplePath || [[0, 1.6], [10, 0]];
  const tr = TRACKS[trackResult?.trackId] || {};
  const maxX = Math.max(10, ...pts.map((p) => p[0]));
  const maxZ = Math.max(3.5, tr.ceilingM ? tr.ceilingM + 0.5 : 0, ...pts.map((p) => p[1]));
  const tx = (x) => (625 + (Math.max(0, x) / maxX) * 245).toFixed(1);
  const tz = (z) => (272 - (Math.max(0, z) / maxZ) * 210).toFixed(1);
  const pathStr = pts.map((p, i) => `${i === 0 ? "M" : "L"}${tx(p[0])} ${tz(p[1])}`).join(" ");
  const ceilLine = tr.ceilingM
    ? `<line x1="625" y1="${tz(tr.ceilingM)}" x2="870" y2="${tz(tr.ceilingM)}" stroke="#dc2626" stroke-width="1.2" stroke-dasharray="5 3"/><text x="868" y="${(+tz(tr.ceilingM) - 4).toFixed(1)}" text-anchor="end" font-family="monospace" font-size="10" fill="#dc2626">Ceiling ${tr.ceilingM}m</text>`
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="320" viewBox="0 0 900 320">
  <rect width="900" height="320" fill="#ffffff"/>
  <rect x="10" y="10" width="280" height="300" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>
  <rect x="305" y="10" width="290" height="300" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>
  <rect x="610" y="10" width="280" height="300" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>

  <text x="150" y="30" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#0f172a">1. A4 Crease Pattern (${land ? "Landscape" : "Portrait"})</text>
  <rect x="${(p1Cx - (W * p1Scale) / 2).toFixed(1)}" y="${(p1Cy - (H * p1Scale) / 2).toFixed(1)}" width="${(W * p1Scale).toFixed(1)}" height="${(H * p1Scale).toFixed(1)}" fill="#fff" stroke="#64748b" stroke-width="1.2"/>
  ${p1Lines}

  <text x="450" y="30" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#0f172a">2. 3D Folded Shape (${entry.actions?.length || 0} folds · ${entry.maxLayers || "?"} ply)</text>
  ${faces}

  <text x="750" y="30" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#0f172a">3. Flight Trajectory (${esc(trackResult?.trackId || "cruiser")})</text>
  <line x1="625" y1="272" x2="870" y2="272" stroke="#64748b" stroke-width="1.2"/>
  <line x1="625" y1="60" x2="625" y2="272" stroke="#64748b" stroke-width="1.2"/>
  ${ceilLine}
  <path d="${pathStr}" fill="none" stroke="#ff6029" stroke-width="2.4"/>
  <text x="748" y="294" text-anchor="middle" font-family="monospace" font-size="10.5" fill="#334155">Range ${trackResult?.meanDist ?? 0}m · Peak ${trackResult?.meanPeak ?? 0}m · Score ${trackResult?.score ?? 0}/100</text>
</svg>`;
}

/**
 * Convert the 3-view SVG to a PNG base64 string using Playwright (for multimodal MLLM feedback).
 */
export async function renderFeedbackPngBase64(entry, trackResult) {
  const svg = buildFeedbackSvg(entry, trackResult);
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    const alt = path.resolve(__dirname, "../../work/node_modules/playwright/index.mjs");
    if (fs.existsSync(alt)) ({ chromium } = await import(alt));
    else return null;
  }
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 320 } });
    await page.setContent(`<!doctype html><body style="margin:0">${svg}</body>`);
    const buf = await page.screenshot({ type: "png" });
    return buf.toString("base64");
  } finally {
    await browser.close();
  }
}
