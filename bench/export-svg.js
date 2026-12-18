// Printable 1:1 A4 Crease-Pattern SVG Builder (Pure ESM — works in Node & Browser)
import { replay } from "../sim/sheet.js";

const INK = ["#e11d48", "#2563eb", "#059669", "#d97706", "#7c3aed", "#0891b2"];

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

export function buildPrintableSvg(entry) {
  const land = Boolean(entry.landscape);
  const W = land ? 297 : 210;
  const H = land ? 210 : 297;
  const cx = W / 2;
  const cy = H / 2;
  const toX = (m) => +(cx + m * 1000).toFixed(2);
  const toY = (m) => +(cy + m * 1000).toFixed(2);

  const polys = [];
  if (Array.isArray(entry.actions) && entry.actions.length) {
    const sheet = replay(entry.actions, land).at(-1);
    for (const face of sheet) {
      const pts = face.map((v) => `${toX(v[3])},${toY(v[4])}`).join(" ");
      polys.push(`<polygon points="${pts}" fill="none" stroke="#1d4ed8" stroke-width="0.45"/>`);
    }
  }

  const sh = entry.shaping || {};
  const shapeNote = `Camber ${sh.camber ?? 0}° · Reflex ${sh.reflex ?? 0}°${sh.sealed ? " · Sealed spine" : ""}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" stroke="#94a3b8" stroke-width="0.4"/>
  <line x1="${cx}" y1="4" x2="${cx}" y2="${H - 4}" stroke="#cbd5e1" stroke-width="0.3" stroke-dasharray="2 2"/>
  ${polys.join("\n  ")}
  <text x="${cx}" y="9" text-anchor="middle" font-family="sans-serif" font-size="4.2" font-weight="700" fill="#0f172a">↑ NOSE · ${esc(entry.name)}</text>
  <text x="${cx}" y="14" text-anchor="middle" font-family="monospace" font-size="2.8" fill="#475569">PaperPlaneBench 1:1 A4 (${W}×${H} mm) · ${entry.actions?.length || 0} folds · ${entry.maxLayers || "?"} ply · ${shapeNote}</text>
  <g transform="translate(12, ${H - 12})">
    <line x1="0" y1="0" x2="50" y2="0" stroke="#0f172a" stroke-width="0.8"/>
    <line x1="0" y1="-2" x2="0" y2="2" stroke="#0f172a" stroke-width="0.8"/>
    <line x1="50" y1="-2" x2="50" y2="2" stroke="#0f172a" stroke-width="0.8"/>
    <text x="25" y="-2.5" text-anchor="middle" font-family="monospace" font-size="2.8" fill="#0f172a">50 mm scale check (print at 100%)</text>
  </g>
</svg>`;
}
