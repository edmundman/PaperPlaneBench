// PaperPlaneBench Realistic Physics Judge (v2.0)
// 3 Core Tracks + 4 Anti-Memorization Challenge Tracks, rich aero diagnostics
// (CG / static margin, L/D, lateral drift, ceiling hits, buckling), and failure taxonomy.

import { compileSubmission } from "./schema.js";
import { paper, tips } from "../sim/paper.js";
import { fly } from "../sim/panelFlight.js";

export const SIM_VERSION = "paperplanebench-v2.0";

export const TRACKS = {
  // --- 3 CORE TRACKS ---
  cruiser: {
    id: "cruiser",
    group: "core",
    label: "Everyday Cruiser (80 gsm)",
    brief: "Maximize mean distance on standard 80 gsm A4 at everyday hand-throw speeds (10-12 m/s, 10-14 deg, light crosswind).",
    metric: "dist",
    unit: "m",
    options: { gain: 0.85, cd: 0.014, shift: 0.14, refined: true, realistic: true, gsm: 80, microns: 102, humidity: 0.45 },
    flight: { height: 1.6, maxTime: 18, offset: 2.5 },
    throws: [
      { speed: 10.0, angle: 10, wind: -0.4 }, { speed: 10.0, angle: 10, wind: 0.4 },
      { speed: 10.0, angle: 14, wind: -0.4 }, { speed: 10.0, angle: 14, wind: 0.4 },
      { speed: 11.0, angle: 10, wind: -0.3 }, { speed: 11.0, angle: 10, wind: 0.3 },
      { speed: 11.0, angle: 14, wind: -0.3 }, { speed: 11.0, angle: 14, wind: 0.3 },
      { speed: 12.0, angle: 10, wind: -0.5 }, { speed: 12.0, angle: 10, wind: 0.5 },
      { speed: 12.0, angle: 14, wind: -0.5 }, { speed: 12.0, angle: 14, wind: 0.5 },
    ],
    dartRef: 13.2,
    champRef: 21.4,
  },
  wr_distance: {
    id: "wr_distance",
    group: "core",
    label: "World-Record Distance (100 gsm)",
    brief: "Maximize mean distance on stiff 100 gsm A4 at athletic world-record launch speeds (28-34 m/s, 34-42 deg) without wing buckling.",
    metric: "dist",
    unit: "m",
    options: { gain: 0.88, cd: 0.008, shift: 0.12, refined: true, realistic: true, gsm: 100, microns: 120, humidity: 0.45 },
    flight: { height: 1.8, maxTime: 28, offset: 1.0 },
    throws: [
      { speed: 28.0, angle: 34, wind: -0.3 }, { speed: 28.0, angle: 34, wind: 0.3 },
      { speed: 28.0, angle: 42, wind: -0.3 }, { speed: 28.0, angle: 42, wind: 0.3 },
      { speed: 31.0, angle: 34, wind: -0.4 }, { speed: 31.0, angle: 34, wind: 0.4 },
      { speed: 31.0, angle: 42, wind: -0.4 }, { speed: 31.0, angle: 42, wind: 0.4 },
      { speed: 34.0, angle: 34, wind: -0.5 }, { speed: 34.0, angle: 34, wind: 0.5 },
      { speed: 34.0, angle: 42, wind: -0.5 }, { speed: 34.0, angle: 42, wind: 0.5 },
    ],
    dartRef: 18.0,
    champRef: 84.0,
  },
  hang_time: {
    id: "hang_time",
    group: "core",
    label: "Hang-Time Glider (80 gsm)",
    brief: "Maximize mean flight duration (seconds aloft) on 80 gsm A4 pitched steeply upward (14-16 m/s, 68-76 deg).",
    metric: "dur",
    unit: "s",
    options: { gain: 0.85, cd: 0.01, shift: 0.14, refined: true, realistic: true, gsm: 80, microns: 102, humidity: 0.45 },
    flight: { height: 1.8, maxTime: 28, offset: 2.0 },
    throws: [
      { speed: 14.0, angle: 68, wind: -0.3 }, { speed: 14.0, angle: 68, wind: 0.3 },
      { speed: 14.0, angle: 76, wind: -0.3 }, { speed: 14.0, angle: 76, wind: 0.3 },
      { speed: 15.0, angle: 68, wind: -0.4 }, { speed: 15.0, angle: 68, wind: 0.4 },
      { speed: 15.0, angle: 76, wind: -0.4 }, { speed: 15.0, angle: 76, wind: 0.4 },
      { speed: 16.0, angle: 68, wind: -0.5 }, { speed: 16.0, angle: 68, wind: 0.5 },
      { speed: 16.0, angle: 76, wind: -0.5 }, { speed: 16.0, angle: 76, wind: 0.5 },
    ],
    dartRef: 2.5,
    champRef: 7.6,
  },

  // --- 4 ANTI-MEMORIZATION CHALLENGE TRACKS ---
  ceiling_cap: {
    id: "ceiling_cap",
    group: "challenge",
    label: "Indoor Ceiling Cap (≤ 2.8m)",
    brief: "Maximize flat glide distance inside a low-ceiling hallway (ceiling at 2.8m — touching the ceiling ends the flight immediately!). Launched at 11-13 m/s, 4-8 deg.",
    metric: "dist",
    unit: "m",
    ceilingM: 2.8,
    options: { gain: 0.85, cd: 0.014, shift: 0.14, refined: true, realistic: true, gsm: 80, microns: 102, humidity: 0.45 },
    flight: { height: 1.6, maxTime: 18, offset: 1.5 },
    throws: [
      { speed: 11.0, angle: 4, wind: 0 }, { speed: 11.0, angle: 8, wind: 0 },
      { speed: 12.0, angle: 4, wind: -0.2 }, { speed: 12.0, angle: 4, wind: 0.2 },
      { speed: 12.0, angle: 8, wind: -0.2 }, { speed: 12.0, angle: 8, wind: 0.2 },
      { speed: 13.0, angle: 4, wind: 0 }, { speed: 13.0, angle: 8, wind: 0 },
    ],
    dartRef: 10.5,
    champRef: 18.5,
  },
  crosswind: {
    id: "crosswind",
    group: "challenge",
    label: "Crosswind Corridor (2.5 m/s)",
    brief: "Fly straight downrange in a heavy 2.5 m/s crosswind (12-14 m/s, 10-14 deg). Score penalizes lateral drift: effectiveDist = max(0, x - 1.5 * |y|).",
    metric: "effectiveDist",
    unit: "m",
    driftPenalty: 1.5,
    options: { gain: 0.85, cd: 0.014, shift: 0.14, refined: true, realistic: true, gsm: 80, microns: 102, humidity: 0.45 },
    flight: { height: 1.6, maxTime: 18, offset: 2.0 },
    throws: [
      { speed: 12.0, angle: 10, wind: -2.5 }, { speed: 12.0, angle: 10, wind: 2.5 },
      { speed: 12.0, angle: 14, wind: -2.5 }, { speed: 12.0, angle: 14, wind: 2.5 },
      { speed: 14.0, angle: 10, wind: -2.5 }, { speed: 14.0, angle: 10, wind: 2.5 },
      { speed: 14.0, angle: 14, wind: -2.5 }, { speed: 14.0, angle: 14, wind: 2.5 },
    ],
    dartRef: 9.0,
    champRef: 17.5,
  },
  tail_payload: {
    id: "tail_payload",
    group: "challenge",
    label: "Tail Paperclip Payload (+0.5g)",
    brief: "A 0.5g paperclip is clipped near the tail (+80 mm aft of sheet center), shifting CG rearward. Redesign nose weight/sweep to fly far at 11-13 m/s, 10-14 deg without stalling!",
    metric: "dist",
    unit: "m",
    payload: { massKg: 0.0005, xBodyM: -0.08 }, // -x in body frame is toward tail
    options: { gain: 0.85, cd: 0.014, shift: 0.14, refined: true, realistic: true, gsm: 80, microns: 102, humidity: 0.45 },
    flight: { height: 1.6, maxTime: 18, offset: 2.0 },
    throws: [
      { speed: 11.0, angle: 10, wind: -0.2 }, { speed: 11.0, angle: 10, wind: 0.2 },
      { speed: 11.0, angle: 14, wind: -0.2 }, { speed: 11.0, angle: 14, wind: 0.2 },
      { speed: 13.0, angle: 10, wind: -0.2 }, { speed: 13.0, angle: 10, wind: 0.2 },
      { speed: 13.0, angle: 14, wind: -0.2 }, { speed: 13.0, angle: 14, wind: 0.2 },
    ],
    dartRef: 8.5,
    champRef: 17.5,
  },
  humid_thin: {
    id: "humid_thin",
    group: "challenge",
    label: "Humid Thin Paper (60g · 85% RH)",
    brief: "Fly far at 15-18 m/s (14-20 deg) using floppy 60 gsm paper (76 um) at 85% relative humidity — wide thin wings will buckle unless structurally stiffened!",
    metric: "dist",
    unit: "m",
    options: { gain: 0.85, cd: 0.014, shift: 0.14, refined: true, realistic: true, gsm: 60, microns: 76, humidity: 0.85 },
    flight: { height: 1.6, maxTime: 18, offset: 2.0 },
    throws: [
      { speed: 15.0, angle: 14, wind: -0.3 }, { speed: 15.0, angle: 14, wind: 0.3 },
      { speed: 15.0, angle: 20, wind: -0.3 }, { speed: 15.0, angle: 20, wind: 0.3 },
      { speed: 18.0, angle: 14, wind: -0.3 }, { speed: 18.0, angle: 14, wind: 0.3 },
      { speed: 18.0, angle: 20, wind: -0.3 }, { speed: 18.0, angle: 20, wind: 0.3 },
    ],
    dartRef: 11.0,
    champRef: 21.0,
  },
};

export const CORE_TRACKS = ["cruiser", "wr_distance", "hang_time"];
export const CHALLENGE_TRACKS = ["ceiling_cap", "crosswind", "tail_payload", "humid_thin"];
export const ALL_TRACKS = [...CORE_TRACKS, ...CHALLENGE_TRACKS];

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
      return { ...a, height: Math.max(0.01, a.height + (rand() - 0.5) * 0.001), angle: a.angle + (rand() - 0.5) * 2.5 };
    }
    return {
      ...a,
      offset: a.offset + (rand() - 0.5) * 0.001,
      angle: Math.abs(a.angle) === 180 ? a.angle : a.angle + (rand() - 0.5) * 2.5,
    };
  });
  return { ...entry, actions };
}

/**
 * Apply an optional point-mass payload (e.g. +0.5g tail paperclip) by shifting body CG & mass.
 */
function applyPayload(sh, payload) {
  if (!payload) return sh;
  const b = sh.b;
  const m0 = b.mass;
  const mp = payload.massKg;
  const mNew = m0 + mp;
  const dx = (mp * payload.xBodyM) / mNew;
  const shiftedPatches = (b.patches || []).map((p) => ({
    ...p,
    r: [p.r[0] - dx, p.r[1], p.r[2]],
  }));
  const bNew = { ...b, mass: mNew, patches: shiftedPatches };
  return { ...sh, b: bNew };
}

/**
 * Compute approximate static margin (distance in mm from CG to area-weighted aerodynamic center).
 * Positive static margin => nose-heavy (statically pitch-stable); negative => tail-heavy (stalls).
 */
function computeStaticMarginMm(b) {
  let sumA = 0;
  let sumAx = 0;
  for (const p of b.patches || []) {
    const a = p.a || 0;
    sumA += a;
    sumAx += a * (p.r?.[0] || 0);
  }
  if (sumA <= 0) return 0;
  const xAc = sumAx / sumA;
  return +(-xAc * 1000).toFixed(1);
}

function normalizeScore(val, dartRef, champRef) {
  if (!Number.isFinite(val) || val <= 0) return 0;
  if (val <= dartRef) return Math.max(0, (val / dartRef) * 20);
  const frac = (val - dartRef) / Math.max(1e-6, champRef - dartRef);
  return Math.max(0, Math.min(120, 20 + frac * 80));
}

export function evaluateTrack(entry, trackId, { quick = false, keepSamplePath = false } = {}) {
  const track = TRACKS[trackId];
  if (!track) throw new Error(`Unknown track: ${trackId}`);

  const copies = [entry];
  if (!quick) copies.push(perturbEntry(entry, 4201), perturbEntry(entry, 9107));

  const sheets = copies.map((c) => {
    let sh;
    try {
      sh = paper(c, track.options);
    } catch {
      sh = paper(entry, track.options);
    }
    return applyPayload(sh, track.payload);
  });

  const throwList = quick ? track.throws.filter((_, i) => i % 2 === 0) : track.throws;
  const dists = [];
  const effDists = [];
  const durs = [];
  const peaks = [];
  const drifts = [];
  let maxTipMm = 0;
  let maxBendRad = 0;
  let stallCount = 0;
  let diveCount = 0;
  let ceilingHits = 0;
  let samplePath = null;

  for (let ci = 0; ci < sheets.length; ci++) {
    const sh = sheets[ci];
    const list = ci === 0 ? throwList : throwList.filter((_, i) => i % 2 === 0);
    for (let ti = 0; ti < list.length; ti++) {
      const th = list[ti];
      const path = fly(sh.b, {
        ...track.flight,
        speed: th.speed,
        angle: th.angle,
        wind: th.wind,
        sheet: sh,
        dt: 0.001,
      });

      // Apply ceiling cap if track has ceilingM
      let endIdx = path.length - 1;
      let hitCeiling = false;
      let peakH = 0;
      let localMaxQ = 0;
      for (let k = 0; k < path.length; k++) {
        const st = path[k];
        if (st.pos[2] > peakH) peakH = st.pos[2];
        if (track.ceilingM && st.pos[2] >= track.ceilingM) {
          endIdx = k;
          hitCeiling = true;
          break;
        }
        if (k % 4 === 0 && st.flex) {
          for (const q of st.flex) if (Math.abs(q) > localMaxQ) localMaxQ = Math.abs(q);
          const [l, r] = tips(sh, st.flex);
          maxTipMm = Math.max(maxTipMm, Math.abs(l), Math.abs(r));
        }
      }
      if (hitCeiling) ceilingHits++;
      if (localMaxQ > maxBendRad) maxBendRad = localMaxQ;

      const end = path[endIdx];
      const dist = Math.max(0, end.pos[0]);
      const drift = Math.abs(end.pos[1]);
      const effDist = track.driftPenalty ? Math.max(0, dist - track.driftPenalty * drift) : dist;
      const dur = end.t;

      if (dur < 1.2 && dist < 8) diveCount++;
      if (peakH > 2.8 && dist < peakH * 2.2 && trackId !== "hang_time") stallCount++;
      dists.push(dist);
      effDists.push(effDist);
      durs.push(dur);
      peaks.push(peakH);
      drifts.push(drift);

      if (keepSamplePath && ci === 0 && ti === 0) {
        const stride = Math.max(1, Math.floor(endIdx / 80));
        samplePath = [];
        for (let k = 0; k <= endIdx; k += stride) {
          samplePath.push([+path[k].pos[0].toFixed(2), +path[k].pos[2].toFixed(2)]);
        }
        samplePath.push([+end.pos[0].toFixed(2), +end.pos[2].toFixed(2)]);
      }
    }
  }

  const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const meanDist = avg(dists);
  const bestDist = Math.max(...dists);
  const meanEffDist = avg(effDists);
  const meanDur = avg(durs);
  const bestDur = Math.max(...durs);
  const meanPeak = avg(peaks);
  const meanDrift = avg(drifts);
  const primary =
    track.metric === "dur" ? meanDur : track.metric === "effectiveDist" ? meanEffDist : meanDist;
  const score = normalizeScore(primary, track.dartRef, track.champRef);

  const b = sheets[0].b;
  const staticMarginMm = computeStaticMarginMm(b);
  const glideRatio = +(meanDist / Math.max(0.5, meanPeak)).toFixed(2);
  const buckled = maxBendRad > 0.55;
  const failures = [];
  const notes = [];

  if (buckled) {
    failures.push("BUCKLED");
    notes.push(`Wings buckled (tip flex ${maxTipMm.toFixed(0)} mm) — stiffen nose/leading edge or reduce span.`);
  }
  if (ceilingHits > 0) {
    failures.push("CEILING_HIT");
    notes.push(`Hit ${track.ceilingM}m ceiling on ${ceilingHits}/${dists.length} throws — reduce reflex/camber or pitch trim.`);
  }
  if (diveCount > dists.length * 0.3) {
    failures.push("NOSEDIVE");
    notes.push(`Nosedived early (${diveCount}/${dists.length} throws) — static margin is ${staticMarginMm} mm; add +1.5° to +3.5° reflex or move CG slightly aft.`);
  }
  if (stallCount > dists.length * 0.3) {
    failures.push("STALLED");
    notes.push(`Pitched up & stalled (${stallCount}/${dists.length} throws) — static margin is ${staticMarginMm} mm; layer more paper near the nose to move CG forward.`);
  }
  if (track.driftPenalty && meanDrift > 1.8) {
    failures.push("HIGH_DRIFT");
    notes.push(`Drifted ${meanDrift.toFixed(1)}m sideways in crosswind — increase keel height or reduce dihedral.`);
  }
  if (!notes.length) {
    notes.push(
      score >= 85
        ? `Strong aero balance (static margin ${staticMarginMm} mm, L/D≈${glideRatio}).`
        : `Stable flight (static margin ${staticMarginMm} mm, L/D≈${glideRatio}); refine aspect ratio & reflex trim.`,
    );
  }

  return {
    trackId,
    label: track.label,
    metric: track.metric,
    unit: track.unit,
    meanDist: +meanDist.toFixed(2),
    bestDist: +bestDist.toFixed(2),
    meanEffDist: +meanEffDist.toFixed(2),
    meanDur: +meanDur.toFixed(2),
    bestDur: +bestDur.toFixed(2),
    meanPeak: +meanPeak.toFixed(2),
    meanDrift: +meanDrift.toFixed(2),
    ceilingHits,
    glideRatio,
    staticMarginMm,
    score: +score.toFixed(1),
    maxTipMm: +maxTipMm.toFixed(1),
    buckled,
    failures,
    wingspanMm: +(b.spans[1] * 1000).toFixed(0),
    areaCm2: +(b.area * 1e4).toFixed(0),
    aspectRatio: +b.ar.toFixed(2),
    massG: +(b.mass * 1000).toFixed(2),
    diagnostics: notes,
    ...(samplePath ? { samplePath } : {}),
  };
}

export function judgeSubmission(
  raw,
  { tracks = CORE_TRACKS, meta = {}, quick = false, keepSamplePath = false } = {},
) {
  const compiled = compileSubmission(raw, meta);
  if (!compiled.ok) {
    return {
      ok: false,
      code: compiled.code,
      error: compiled.error,
      compositeScore: 0,
      ...(compiled.entry ? { entry: compiled.entry } : {}),
      tracks: {},
      simVersion: SIM_VERSION,
      feedback: `VALIDATION FAILED [${compiled.code}]: ${compiled.error}. Fix this issue and return valid JSON.`,
    };
  }

  const results = {};
  let sum = 0;
  for (const tid of tracks) {
    results[tid] = evaluateTrack(compiled.entry, tid, { quick, keepSamplePath });
    sum += results[tid].score;
  }
  const compositeScore = +(sum / tracks.length).toFixed(1);

  const lines = [
    `VALID PLANE: "${compiled.entry.name}" (${compiled.entry.landscape ? "Landscape" : "Portrait"} A4, ${compiled.entry.actions.length} folds, ${compiled.entry.maxLayers} ply max, ${compiled.entry.keelMm} mm keel)`,
    `COMPOSITE SCORE: ${compositeScore} / 100`,
  ];
  for (const tid of tracks) {
    const r = results[tid];
    const main =
      r.metric === "dur"
        ? `${r.meanDur}s mean (${r.bestDur}s best)`
        : r.metric === "effectiveDist"
          ? `${r.meanEffDist}m eff. (${r.meanDist}m dist, ${r.meanDrift}m drift)`
          : `${r.meanDist}m mean (${r.bestDist}m best)`;
    const flags = r.failures.length ? ` [${r.failures.join(",")}]` : "";
    lines.push(
      `- ${r.label}: ${main} → ${r.score}/100 | StaticMargin ${r.staticMarginMm}mm · L/D≈${r.glideRatio} · Flex ${r.maxTipMm}mm${flags} | ${r.diagnostics.join(" ")}`,
    );
  }

  return {
    ok: true,
    compositeScore,
    entry: compiled.entry,
    tracks: results,
    simVersion: SIM_VERSION,
    feedback: lines.join("\n"),
  };
}
