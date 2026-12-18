// OrigamiBench Realistic Physics Judge
// Evaluates compiled LLM planes across 3 realistic flexible-paper tracks with
// held-out launch envelopes + fold-perturbation copies, returning scores & telemetry.

import { compileSubmission } from "./schema.js";
import { paper, tips } from "../sim/paper.js";
import { fly } from "../sim/panelFlight.js";

// Held-out launch envelopes (12 throws per track: 3 speeds × 2 angles × 2 crosswinds)
export const TRACKS = {
  cruiser: {
    id: "cruiser",
    label: "Everyday Cruiser (80 gsm)",
    metric: "dist",
    unit: "m",
    options: { gain: 0.85, cd: 0.014, shift: 0.14, refined: true, realistic: true, gsm: 80, microns: 102, humidity: 0.45 },
    flight: { height: 1.6, maxTime: 18, offset: 2.5 },
    throws: [
      { speed: 10.0, angle: 10, wind: -0.4 },
      { speed: 10.0, angle: 10, wind: 0.4 },
      { speed: 10.0, angle: 14, wind: -0.4 },
      { speed: 10.0, angle: 14, wind: 0.4 },
      { speed: 11.0, angle: 10, wind: -0.3 },
      { speed: 11.0, angle: 10, wind: 0.3 },
      { speed: 11.0, angle: 14, wind: -0.3 },
      { speed: 11.0, angle: 14, wind: 0.3 },
      { speed: 12.0, angle: 10, wind: -0.5 },
      { speed: 12.0, angle: 10, wind: 0.5 },
      { speed: 12.0, angle: 14, wind: -0.5 },
      { speed: 12.0, angle: 14, wind: 0.5 },
    ],
    // Calibration anchors: Classic Dart ≈ 20 pts, Horizon RL Champion ≈ 100 pts
    dartRef: 11.4,
    champRef: 21.4,
  },
  wr_distance: {
    id: "wr_distance",
    label: "World-Record Distance (100 gsm)",
    metric: "dist",
    unit: "m",
    options: { gain: 0.88, cd: 0.008, shift: 0.12, refined: true, realistic: true, gsm: 100, microns: 120, humidity: 0.45 },
    flight: { height: 1.8, maxTime: 28, offset: 1.0 },
    throws: [
      { speed: 28.0, angle: 34, wind: -0.3 },
      { speed: 28.0, angle: 34, wind: 0.3 },
      { speed: 28.0, angle: 42, wind: -0.3 },
      { speed: 28.0, angle: 42, wind: 0.3 },
      { speed: 31.0, angle: 34, wind: -0.4 },
      { speed: 31.0, angle: 34, wind: 0.4 },
      { speed: 31.0, angle: 42, wind: -0.4 },
      { speed: 31.0, angle: 42, wind: 0.4 },
      { speed: 34.0, angle: 34, wind: -0.5 },
      { speed: 34.0, angle: 34, wind: 0.5 },
      { speed: 34.0, angle: 42, wind: -0.5 },
      { speed: 34.0, angle: 42, wind: 0.5 },
    ],
    // Calibration anchors: Classic Dart ≈ 20 pts, Apex-100 RL Champion ≈ 100 pts
    dartRef: 22.0,
    champRef: 87.1,
  },
  hang_time: {
    id: "hang_time",
    label: "Hang-Time Glider (80 gsm)",
    metric: "dur",
    unit: "s",
    options: { gain: 0.85, cd: 0.01, shift: 0.14, refined: true, realistic: true, gsm: 80, microns: 102, humidity: 0.45 },
    flight: { height: 1.8, maxTime: 28, offset: 2.0 },
    throws: [
      { speed: 14.0, angle: 68, wind: -0.3 },
      { speed: 14.0, angle: 68, wind: 0.3 },
      { speed: 14.0, angle: 76, wind: -0.3 },
      { speed: 14.0, angle: 76, wind: 0.3 },
      { speed: 15.0, angle: 68, wind: -0.4 },
      { speed: 15.0, angle: 68, wind: 0.4 },
      { speed: 15.0, angle: 76, wind: -0.4 },
      { speed: 15.0, angle: 76, wind: 0.4 },
      { speed: 16.0, angle: 68, wind: -0.5 },
      { speed: 16.0, angle: 68, wind: 0.5 },
      { speed: 16.0, angle: 76, wind: -0.5 },
      { speed: 16.0, angle: 76, wind: 0.5 },
    ],
    // Calibration anchors: Classic Dart ≈ 20 pts, Cloud-9 RL Champion ≈ 100 pts
    dartRef: 2.8,
    champRef: 8.03,
  },
};

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function perturbEntry(entry, seed) {
  if (!Array.isArray(entry.actions)) return entry;
  const rand = seededRand(seed);
  const actions = entry.actions.map((a) => {
    if (a.type === "keel") {
      return {
        ...a,
        height: Math.max(0.01, a.height + (rand() - 0.5) * 0.001),
        angle: a.angle + (rand() - 0.5) * 2.5,
      };
    }
    return {
      ...a,
      offset: a.offset + (rand() - 0.5) * 0.001, // ±0.5 mm crease jitter
      angle: Math.abs(a.angle) === 180 ? a.angle : a.angle + (rand() - 0.5) * 2.5,
    };
  });
  return { ...entry, actions };
}

function normalizeScore(val, dartRef, champRef) {
  if (!Number.isFinite(val) || val <= 0) return 0;
  if (val <= dartRef) {
    return Math.max(0, (val / dartRef) * 20);
  }
  const frac = (val - dartRef) / Math.max(1e-6, champRef - dartRef);
  return Math.max(0, Math.min(120, 20 + frac * 80));
}

/**
 * Evaluate a compiled aircraft entry on one track (nominal + perturbed copies).
 */
export function evaluateTrack(entry, trackId, { quick = false } = {}) {
  const track = TRACKS[trackId];
  if (!track) throw new Error(`Unknown track: ${trackId}`);

  // Build nominal flexible paper model + 2 perturbed copies (or 0 in quick browser mode)
  const copies = [entry];
  if (!quick) {
    copies.push(perturbEntry(entry, 4201), perturbEntry(entry, 9107));
  }

  const sheets = copies.map((c) => {
    try {
      return paper(c, track.options);
    } catch {
      return paper(entry, track.options);
    }
  });

  const throwList = quick ? track.throws.filter((_, i) => i % 3 === 0) : track.throws;
  const dists = [];
  const durs = [];
  const peaks = [];
  let maxTipMm = 0;
  let maxBendRad = 0;
  let stallCount = 0;
  let diveCount = 0;

  for (let ci = 0; ci < sheets.length; ci++) {
    const sh = sheets[ci];
    // For perturbed copies, test every 2nd throw to keep evaluation fast (~0.4s/plane)
    const list = ci === 0 ? throwList : throwList.filter((_, i) => i % 2 === 0);
    for (const th of list) {
      const path = fly(sh.b, {
        ...track.flight,
        speed: th.speed,
        angle: th.angle,
        wind: th.wind,
        sheet: sh,
        dt: 0.001,
      });
      const end = path.at(-1);
      const dist = Math.max(0, end.pos[0]);
      const dur = end.t;
      let peakH = 0;
      let minVz = 0;
      let localMaxQ = 0;
      for (let k = 0; k < path.length; k += 4) {
        const st = path[k];
        if (st.pos[2] > peakH) peakH = st.pos[2];
        if (st.vel && st.vel[2] < minVz) minVz = st.vel[2];
        if (st.flex) {
          for (let q of st.flex) {
            if (Math.abs(q) > localMaxQ) localMaxQ = Math.abs(q);
          }
          const [l, r] = tips(sh, st.flex);
          maxTipMm = Math.max(maxTipMm, Math.abs(l), Math.abs(r));
        }
      }
      if (localMaxQ > maxBendRad) maxBendRad = localMaxQ;
      if (dur < 1.2 && dist < 8) diveCount++;
      if (peakH > 2.8 && dist < peakH * 2.2 && trackId !== "hang_time") stallCount++;
      dists.push(dist);
      durs.push(dur);
      peaks.push(peakH);
    }
  }

  const meanDist = dists.reduce((a, b) => a + b, 0) / dists.length;
  const bestDist = Math.max(...dists);
  const meanDur = durs.reduce((a, b) => a + b, 0) / durs.length;
  const bestDur = Math.max(...durs);
  const meanPeak = peaks.reduce((a, b) => a + b, 0) / peaks.length;
  const primary = track.metric === "dur" ? meanDur : meanDist;
  const score = normalizeScore(primary, track.dartRef, track.champRef);

  const b = sheets[0].b;
  const buckled = maxBendRad > 0.55;
  const notes = [];
  if (buckled) notes.push(`Wings buckled under load (max tip flex ${maxTipMm.toFixed(0)} mm) — stiffen nose/wings or reduce span.`);
  if (diveCount > dists.length * 0.3) notes.push("Frequently nosedived early — move CG slightly aft or add positive elevator reflex (+2° to +4°).");
  if (stallCount > dists.length * 0.3) notes.push("Frequently pitched up and stalled — add more nose layers to move CG forward or reduce reflex.");
  if (!notes.length) {
    notes.push(
      score >= 85
        ? "Excellent aerodynamic balance and structural rigidity."
        : "Stable flight; refine wing aspect ratio, nose weight, and reflex trim for higher L/D.",
    );
  }

  return {
    trackId,
    label: track.label,
    metric: track.metric,
    unit: track.unit,
    meanDist: +meanDist.toFixed(2),
    bestDist: +bestDist.toFixed(2),
    meanDur: +meanDur.toFixed(2),
    bestDur: +bestDur.toFixed(2),
    meanPeak: +meanPeak.toFixed(2),
    score: +score.toFixed(1),
    maxTipMm: +maxTipMm.toFixed(1),
    buckled,
    wingspanMm: +(b.spans[1] * 1000).toFixed(0),
    areaCm2: +(b.area * 1e4).toFixed(0),
    aspectRatio: +b.ar.toFixed(2),
    massG: +(b.mass * 1000).toFixed(2),
    diagnostics: notes,
  };
}

/**
 * Full benchmark judge for one raw LLM submission (JSON string or object).
 */
export function judgeSubmission(raw, { tracks = ["cruiser", "wr_distance", "hang_time"], meta = {}, quick = false } = {}) {
  const compiled = compileSubmission(raw, meta);
  if (!compiled.ok) {
    return {
      ok: false,
      code: compiled.code,
      error: compiled.error,
      compositeScore: 0,
      tracks: {},
      feedback: `VALIDATION FAILED [${compiled.code}]: ${compiled.error}. Fix this issue and return valid JSON.`,
    };
  }

  const results = {};
  let sum = 0;
  for (const tid of tracks) {
    results[tid] = evaluateTrack(compiled.entry, tid, { quick });
    sum += results[tid].score;
  }
  const compositeScore = +(sum / tracks.length).toFixed(1);

  const lines = [
    `VALID PLANE: "${compiled.entry.name}" (${compiled.entry.landscape ? "Landscape" : "Portrait"} A4, ${compiled.entry.actions.length} folds, ${compiled.entry.maxLayers} ply max, ${compiled.entry.keelMm} mm keel)`,
    `COMPOSITE SCORE: ${compositeScore} / 100`,
  ];
  for (const tid of tracks) {
    const r = results[tid];
    const main = r.metric === "dur" ? `${r.meanDur}s mean (${r.bestDur}s best)` : `${r.meanDist}m mean (${r.bestDist}m best)`;
    lines.push(`- ${r.label}: ${main} → ${r.score}/100 | Tip flex ${r.maxTipMm}mm${r.buckled ? " [BUCKLED]" : ""} | ${r.diagnostics.join(" ")}`);
  }

  return {
    ok: true,
    compositeScore,
    entry: compiled.entry,
    tracks: results,
    feedback: lines.join("\n"),
  };
}

