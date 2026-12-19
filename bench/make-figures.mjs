// Publication-Ready Vector Figure (SVG) & LaTeX Table Generator for PaperPlaneBench
// Usage: node bench/make-figures.mjs
// Outputs:
//   paper/figures/fig1_modes.svg    — Main grouped bar chart across modes (Zero-Shot, Iter-Text, Iter+Vision, Agentic)
//   paper/figures/fig2_cost.svg     — Cost & Token Efficiency scatter (Score vs Estimated USD Cost)
//   paper/figures/fig3_taxonomy.svg — Failure Taxonomy horizontal bar chart
//   paper/figures/fig4_gallery.svg  — Qualitative 3D + A4 Crease Pattern gallery of top LLM vs RL planes
//   paper/tables.tex                — Ready-to-paste LaTeX tables (Core 3 Tracks + 4 Challenge Tracks)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { replay } from "../sim/sheet.js";
import { CORE_TRACKS, CHALLENGE_TRACKS } from "./judge.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "paper/figures");
fs.mkdirSync(outDir, { recursive: true });

// Approximate public API pricing ($ per 1M tokens: [input, output/reasoning])
export const PRICING = {
  "gpt-6.3-astra": [5.0, 20.0],
  "gpt-6.2-sol": [1.5, 6.0],
  "claude-opus-5-5": [15.0, 75.0],
  "claude-sonnet-5-5": [3.0, 15.0],
  "gemini-4-hydrogen": [1.25, 10.0],
  "gemini-3.8-flash": [0.3, 2.5],
};

export function estimateCostUsd(rec) {
  const u = rec.usage;
  if (!u) return null;
  const [pIn, pOut] = PRICING[rec.model] || [3.0, 15.0];
  const inCost = ((u.inputTokens || 0) / 1e6) * pIn;
  const outCost = (((u.outputTokens || 0) + (u.reasoningTokens || 0)) / 1e6) * pOut;
  return +(inCost + outCost).toFixed(4);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function coreScore(rec) {
  if (!rec?.ok || !rec.tracks) return 0;
  const vals = CORE_TRACKS.map((t) => rec.tracks[t]?.score).filter((v) => typeof v === "number");
  return vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : 0;
}

function challengeScore(rec) {
  if (!rec?.ok || !rec.tracks) return null;
  const vals = CHALLENGE_TRACKS.map((t) => rec.tracks[t]?.score).filter((v) => typeof v === "number");
  return vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : null;
}

const data = JSON.parse(fs.readFileSync(path.join(root, "bench/results.json"), "utf8"));
const entries = data.entries || [];
const models = ["gpt-6.3-astra", "claude-opus-5-5", "gemini-4-hydrogen", "gpt-6.2-sol", "claude-sonnet-5-5", "gemini-3.8-flash"];

// --- FIG 1: Grouped Bar Chart across Modes (Core 3-Track Score) ---
{
  const W = 920, H = 400, padL = 62, padR = 24, padT = 56, padB = 72;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const modes = [
    { key: "zero-shot", label: "Zero-Shot", col: "#94a3b8" },
    { key: "iterative-5-text", label: "Iterative (Text)", col: "#3b82f6" },
    { key: "iterative-5+vision", label: "Iterative + Vision", col: "#8b5cf6" },
    { key: "agentic-specialist", label: "Agentic Specialist", col: "#ff6029" },
  ];
  const maxY = 70;
  const yOf = (v) => padT + plotH * (1 - Math.min(maxY, v) / maxY);
  const groupW = plotW / models.length;
  const barW = Math.min(24, (groupW - 22) / modes.length);

  let bars = "";
  models.forEach((m, mi) => {
    const gx = padL + mi * groupW + groupW / 2;
    modes.forEach((md, ki) => {
      const rec = entries.find((e) => !e.isReference && e.model === m && e.mode === md.key);
      const val = rec ? coreScore(rec) : 0;
      const x = gx - (modes.length * barW) / 2 + ki * barW;
      const y = yOf(val);
      const h = Math.max(2, padT + plotH - y);
      bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(barW - 3).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${md.col}"/>`;
      if (val > 0) {
        bars += `<text x="${(x + (barW - 3) / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-family="monospace" font-size="9.5" fill="#334155">${val.toFixed(0)}</text>`;
      }
    });
    bars += `<text x="${gx.toFixed(1)}" y="${H - 42}" text-anchor="middle" font-family="sans-serif" font-size="11.5" font-weight="600" fill="#0f172a">${esc(m)}</text>`;
  });

  const dartY = yOf(19.8);
  const apexY = yOf(56.0);
  const legend = modes
    .map((md, i) => `<rect x="${padL + i * 165}" y="26" width="12" height="12" rx="2" fill="${md.col}"/><text x="${padL + i * 165 + 17}" y="36" font-family="sans-serif" font-size="11.5" fill="#334155">${md.label}</text>`)
    .join("");

  const svg1 = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${padL}" y="18" font-family="sans-serif" font-size="14" font-weight="700" fill="#0f172a">Figure 1: Core 3-Track Score Across Evaluation Modes (0–100 Scale)</text>
  ${legend}
  ${[0, 20, 40, 60].map((v) => `<line x1="${padL}" y1="${yOf(v).toFixed(1)}" x2="${W - padR}" y2="${yOf(v).toFixed(1)}" stroke="#e2e8f0"/><text x="${padL - 8}" y="${(yOf(v) + 4).toFixed(1)}" text-anchor="end" font-family="monospace" font-size="10.5" fill="#64748b">${v}</text>`).join("")}
  <line x1="${padL}" y1="${dartY.toFixed(1)}" x2="${W - padR}" y2="${dartY.toFixed(1)}" stroke="#64748b" stroke-dasharray="5 4" stroke-width="1.2"/>
  <text x="${W - padR - 4}" y="${(dartY - 4).toFixed(1)}" text-anchor="end" font-family="monospace" font-size="10" fill="#64748b">Classic Dart (19.8)</text>
  <line x1="${padL}" y1="${apexY.toFixed(1)}" x2="${W - padR}" y2="${apexY.toFixed(1)}" stroke="#dc2626" stroke-dasharray="5 4" stroke-width="1.2"/>
  <text x="${W - padR - 4}" y="${(apexY - 4).toFixed(1)}" text-anchor="end" font-family="monospace" font-size="10" fill="#dc2626">Apex-100 RL Core Mean (56.0)</text>
  ${bars}
  <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#0f172a" stroke-width="1.2"/>
</svg>`;
  fs.writeFileSync(path.join(outDir, "fig1_modes.svg"), svg1);
}

// --- FIG 2: Score vs Cost ($) Scatter (Log X-Axis + De-Overlapped Labels) ---
{
  const W = 860, H = 410, padL = 64, padR = 36, padT = 66, padB = 56;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const pts = entries
    .filter((e) => !e.isReference && e.ok && e.usage)
    .map((e) => {
      const modeTag = e.mode.includes("agentic")
        ? "agentic"
        : e.mode.includes("vision")
          ? "vision"
          : e.mode.includes("text")
            ? "text"
            : "zero";
      const col =
        modeTag === "agentic"
          ? "#ff6029"
          : modeTag === "vision"
            ? "#8b5cf6"
            : modeTag === "text"
              ? "#3b82f6"
              : "#64748b";
      return { ...e, cost: estimateCostUsd(e), cs: coreScore(e), modeTag, col };
    })
    .filter((e) => e.cost !== null && e.cost > 0);

  const minC = 0.008;
  const maxC = Math.max(3.2, ...pts.map((p) => p.cost * 1.25));
  const logMin = Math.log10(minC);
  const logMax = Math.log10(maxC);
  const maxS = 55;
  const xOf = (c) => padL + ((Math.log10(Math.max(minC, c)) - logMin) / (logMax - logMin)) * plotW;
  const yOf = (s) => padT + plotH * (1 - Math.min(maxS, s) / maxS);

  // Place labels with greedy collision avoidance (supports left/right/above/below)
  const placed = [];
  const labelSvg = [];
  const sortedPts = [...pts].sort((a, b) => b.cs - a.cs);
  for (const p of sortedPts) {
    const px = xOf(p.cost);
    const py = yOf(p.cs);
    const txt = `${p.model} (${p.modeTag})`;
    const estW = txt.length * 5.7 + 8;
    const estH = 14;
    const preferLeft = px + estW + 14 > W - padR;
    const candidates = preferLeft
      ? [
          { dx: -10, dy: 4, anchor: "end" },
          { dx: -10, dy: -11, anchor: "end" },
          { dx: -10, dy: 17, anchor: "end" },
          { dx: 0, dy: -13, anchor: "middle" },
          { dx: 0, dy: 20, anchor: "middle" },
        ]
      : [
          { dx: 10, dy: 4, anchor: "start" },
          { dx: 10, dy: -11, anchor: "start" },
          { dx: 10, dy: 17, anchor: "start" },
          { dx: -10, dy: 4, anchor: "end" },
          { dx: -10, dy: -11, anchor: "end" },
          { dx: -10, dy: 17, anchor: "end" },
          { dx: 10, dy: -24, anchor: "start" },
          { dx: 10, dy: 28, anchor: "start" },
        ];
    let best = candidates[0];
    let bestBox = null;
    for (const c of candidates) {
      const lx = px + c.dx;
      const ly = py + c.dy;
      const bx0 = c.anchor === "end" ? lx - estW : c.anchor === "middle" ? lx - estW / 2 : lx;
      const bx1 = bx0 + estW;
      const by0 = ly - estH + 3;
      const by1 = ly + 3;
      if (bx0 < padL + 2 || bx1 > W - 8 || by0 < padT - 4 || by1 > padT + plotH - 2) continue;
      const collides = placed.some((b) => !(bx1 < b.x0 - 3 || bx0 > b.x1 + 3 || by1 < b.y0 - 2 || by0 > b.y1 + 2));
      if (!collides) {
        best = c;
        bestBox = { x0: bx0, x1: bx1, y0: by0, y1: by1 };
        break;
      }
    }
    const lx = px + best.dx;
    const ly = py + best.dy;
    if (!bestBox) {
      const bx0 = best.anchor === "end" ? lx - estW : best.anchor === "middle" ? lx - estW / 2 : lx;
      bestBox = { x0: bx0, x1: bx0 + estW, y0: ly - estH + 3, y1: ly + 3 };
    }
    placed.push(bestBox);
    const needLeader = Math.hypot(best.dx, best.dy - 4) > 13;
    const leader = needLeader
      ? `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${(lx - (best.anchor === "start" ? 2 : best.anchor === "end" ? -2 : 0)).toFixed(1)}" y2="${(ly - 3).toFixed(1)}" stroke="#cbd5e1" stroke-width="1"/>`
      : "";
    labelSvg.push(
      `${leader}<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${best.anchor}" font-family="sans-serif" font-size="10.5" font-weight="500" fill="#1e293b" stroke="#ffffff" stroke-width="3" paint-order="stroke">${esc(txt)}</text>`,
    );
  }

  const dots = sortedPts
    .map(
      (p) =>
        `<circle cx="${xOf(p.cost).toFixed(1)}" cy="${yOf(p.cs).toFixed(1)}" r="6" fill="${p.col}" fill-opacity="0.92" stroke="#ffffff" stroke-width="1.6"/>`,
    )
    .join("");

  const xTicks = [0.01, 0.03, 0.1, 0.3, 1.0, 3.0].filter((v) => v <= maxC);
  const xGrid = xTicks
    .map((v) => {
      const x = xOf(v).toFixed(1);
      const lbl = v < 0.1 ? `$${v.toFixed(2)}` : v < 1 ? `$${v.toFixed(2)}` : `$${v.toFixed(0)}`;
      return `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + plotH}" stroke="#f1f5f9"/><line x1="${x}" y1="${padT + plotH}" x2="${x}" y2="${padT + plotH + 5}" stroke="#64748b"/><text x="${x}" y="${padT + plotH + 18}" text-anchor="middle" font-family="monospace" font-size="10.5" fill="#475569">${lbl}</text>`;
    })
    .join("");

  const legendItems = [
    { label: "Agentic Specialist", col: "#ff6029" },
    { label: "Iterative + Vision", col: "#8b5cf6" },
    { label: "Iterative (Text)", col: "#3b82f6" },
    { label: "Zero-Shot", col: "#64748b" },
  ];
  const legend2 = legendItems
    .map(
      (it, i) =>
        `<circle cx="${padL + i * 155 + 6}" cy="44" r="5" fill="${it.col}"/><text x="${padL + i * 155 + 16}" y="48" font-family="sans-serif" font-size="11" fill="#334155">${it.label}</text>`,
    )
    .join("");

  const svg2 = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="${padL}" y="24" font-family="sans-serif" font-size="14.5" font-weight="700" fill="#0f172a">Figure 2: Cost Efficiency — Core 3-Track Score vs. Estimated API Spend (Log Scale)</text>
  ${legend2}
  ${xGrid}
  ${[0, 15, 30, 45].map((v) => `<line x1="${padL}" y1="${yOf(v).toFixed(1)}" x2="${W - padR}" y2="${yOf(v).toFixed(1)}" stroke="#e2e8f0"/><text x="${padL - 9}" y="${(yOf(v) + 4).toFixed(1)}" text-anchor="end" font-family="monospace" font-size="10.5" fill="#64748b">${v}</text>`).join("")}
  <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#0f172a" stroke-width="1.2"/>
  <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#0f172a" stroke-width="1.2"/>
  <text x="${padL + plotW / 2}" y="${H - 12}" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#334155">Estimated API Cost per Run (USD, log scale)</text>
  <text x="18" y="${padT + plotH / 2}" text-anchor="middle" font-family="sans-serif" font-size="11.5" fill="#334155" transform="rotate(-90 18 ${padT + plotH / 2})">Core Score (0–100)</text>
  ${dots}
  ${labelSvg.join("\n  ")}
</svg>`;
  fs.writeFileSync(path.join(outDir, "fig2_cost.svg"), svg2);
}

// --- FIG 3: Failure Taxonomy ---
{
  const counts = {};
  for (const e of entries) {
    if (e.isReference) continue;
    if (!e.ok && e.code) counts[e.code] = (counts[e.code] || 0) + 1;
    for (const [k, v] of Object.entries(e.failureTaxonomy || {})) counts[k] = (counts[k] || 0) + v;
  }
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const W = 680, H = Math.max(200, 72 + rows.length * 28);
  const maxC = Math.max(1, ...rows.map((r) => r[1]));
  const bars = rows
    .map(([code, n], i) => {
      const y = 50 + i * 28;
      const bw = (n / maxC) * 410;
      return `<text x="170" y="${y + 14}" text-anchor="end" font-family="monospace" font-size="11" fill="#0f172a">${esc(code)}</text><rect x="180" y="${y}" width="${bw.toFixed(1)}" height="18" rx="4" fill="#ef4444" fill-opacity="0.82"/><text x="${(186 + bw).toFixed(1)}" y="${y + 13}" font-family="monospace" font-size="11" font-weight="700" fill="#334155">${n}</text>`;
    })
    .join("");
  const svg3 = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  <text x="20" y="28" font-family="sans-serif" font-size="14" font-weight="700" fill="#0f172a">Figure 3: Failure Taxonomy Across All LLM Evaluations</text>
  ${bars}
</svg>`;
  fs.writeFileSync(path.join(outDir, "fig3_taxonomy.svg"), svg3);
}

// --- FIG 4: Qualitative 3D Plane Gallery (Top 4 Planes) ---
{
  const picks = [
    entries.find((e) => e.entry?.name === "Bolt 6"),
    entries.find((e) => e.entry?.name?.includes("Triple-Tuck Landscape")),
    entries.find((e) => e.entry?.name === "Apex-Delta All-Rounder"),
    entries.find((e) => e.entry?.name?.includes("Apex-100")),
  ].filter(Boolean);

  const W = 920, H = 260;
  const cw = W / Math.max(1, picks.length);
  const cards = picks
    .map((rec, idx) => {
      const x0 = idx * cw;
      const e = rec.entry;
      const sheet = Array.isArray(e.actions) ? replay(e.actions, Boolean(e.landscape)).at(-1) : [];
      const yaw = 0.72, pitch = 0.52;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const proj = (p) => {
        const x1 = p[0] * cy - p[1] * sy, y1 = p[0] * sy + p[1] * cy, z1 = p[2] || 0;
        return [x1, y1 * sp - z1 * cp, y1 * cp + z1 * sp];
      };
      const allP = sheet.flat().map(proj);
      const xs = allP.map((p) => p[0]), ys = allP.map((p) => p[1]);
      const span = Math.max(1e-4, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      const sc = 145 / span;
      const cx = x0 + cw / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * sc;
      const cy0 = 148 - ((Math.max(...ys) + Math.min(...ys)) / 2) * sc;
      const polys = sheet
        .map((f) => {
          const pts = f.map(proj);
          return { d: pts.reduce((a, p) => a + p[2], 0) / pts.length, s: pts.map((p) => `${(cx + p[0] * sc).toFixed(1)},${(cy0 + p[1] * sc).toFixed(1)}`).join(" ") };
        })
        .sort((a, b) => a.d - b.d)
        .map((f) => `<polygon points="${f.s}" fill="#fff" fill-opacity="0.9" stroke="${e.color || "#334155"}" stroke-width="1.1"/>`)
        .join("");
      return `<rect x="${x0 + 8}" y="10" width="${cw - 16}" height="${H - 20}" rx="10" fill="#f8fafc" stroke="#e2e8f0"/><text x="${x0 + cw / 2}" y="30" text-anchor="middle" font-family="sans-serif" font-size="11.5" font-weight="700" fill="#0f172a">${esc(e.name.slice(0, 26))}</text><text x="${x0 + cw / 2}" y="45" text-anchor="middle" font-family="monospace" font-size="10" fill="#64748b">${esc(rec.model)} · ${rec.compositeScore}/100</text>${polys}<text x="${x0 + cw / 2}" y="${H - 20}" text-anchor="middle" font-family="monospace" font-size="10" fill="#334155">${e.landscape ? "Landscape" : "Portrait"} · ${e.actions?.length || 0} folds · ${e.maxLayers || "?"} ply</text>`;
    })
    .join("");
  fs.writeFileSync(path.join(outDir, "fig4_gallery.svg"), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#ffffff"/>${cards}</svg>`);
}

// --- LATEX TABLES (paper/tables.tex) ---
const texRows = entries
  .map((r) => {
    const cs = coreScore(r);
    const ch = challengeScore(r);
    const c = r.tracks?.cruiser ? `${r.tracks.cruiser.meanDist}\\,m` : "--";
    const w = r.tracks?.wr_distance ? `${r.tracks.wr_distance.meanDist}\\,m` : "--";
    const h = r.tracks?.hang_time ? `${r.tracks.hang_time.meanDur}\\,s` : "--";
    const cost = estimateCostUsd(r);
    const costStr = cost !== null ? `\\$${cost.toFixed(2)}` : "--";
    const status = r.ok ? esc(r.entry.name).replace(/—/g, "---") : `\\textit{FAIL: ${r.code}}`;
    return `${esc(r.model)} & ${esc(r.mode)} & ${status} & ${c} & ${w} & ${h} & \\textbf{${cs.toFixed(1)}} & ${ch !== null ? ch.toFixed(1) : "--"} & ${costStr} \\\\`;
  })
  .join("\n");

const tex = `% Auto-generated by bench/make-figures.mjs (simHash=${data.simHash})
\\begin{table*}[t]
\\centering
\\small
\\caption{PaperPlaneBench Multi-Mode Evaluation Results (simHash \\texttt{${data.simHash}}).}
\\begin{tabular}{lllrrrrrr}
\\toprule
Model & Mode & Plane / Status & Cruiser & WR Dist & Hang-Time & Core (3) & Chall. (4) & Est. Cost \\\\
\\midrule
${texRows}
\\bottomrule
\\end{tabular}
\\label{tab:main}
\\end{table*}
`;
fs.writeFileSync(path.join(root, "paper/tables.tex"), tex);
console.log(`Generated 4 vector SVG figures in paper/figures/ and paper/tables.tex (${entries.length} rows)!`);
