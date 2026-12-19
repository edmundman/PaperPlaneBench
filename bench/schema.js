// PaperPlaneBench JSON Schema Converter & Validator (v3.0)
// Supports both exact mm coordinates (`from_mm`/`to_mm`) AND live relative fold primitives
// (`nose_corner`, `nose_tuck`, `wing_sweep`, `winglet`, `elevon`), `scope: "wings_only"`, and `washout_deg`.

import { replay, fold, check, blank } from "../sim/sheet.js";
import { foldAudit } from "../sim/stack.js";
import { airframe } from "../sim/airframe.js";

export const LIMITS = {
  maxFolds: 12,
  maxLayers: 10,
  minKeelMm: 12,
  maxKeelMm: 45,
  camber: [-3, 5],
  reflex: [-2, 6],
  washout: [-8, 8],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function num(v, name) {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`INVALID_NUMBER:${name}`);
  return n;
}

function sheetBounds(sheet) {
  const pts = sheet.flat();
  let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
  for (const p of pts) {
    if (p[0] < xMin) xMin = p[0];
    if (p[0] > xMax) xMax = p[0];
    if (p[1] < yMin) yMin = p[1];
    if (p[1] > yMax) yMax = p[1];
  }
  return { xMin, xMax, yMin, yMax, width: xMax - xMin, length: yMax - yMin, halfSpan: Math.max(Math.abs(xMin), Math.abs(xMax)) };
}

function pointsToCrease(fromMm, toMm, side = "outer") {
  if (!Array.isArray(fromMm) || fromMm.length !== 2 || !Array.isArray(toMm) || toMm.length !== 2) {
    throw new Error("INVALID_POINTS:from_mm and to_mm must be [x, y] pairs in mm");
  }
  const x1 = num(fromMm[0], "from_mm[0]") / 1000;
  const y1 = num(fromMm[1], "from_mm[1]") / 1000;
  const x2 = num(toMm[0], "to_mm[0]") / 1000;
  const y2 = num(toMm[1], "to_mm[1]") / 1000;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) throw new Error("DEGENERATE_CREASE:from_mm and to_mm are identical");

  let nx = -dy / len;
  let ny = dx / len;
  let offset = nx * x1 + ny * y1;

  if (side === "outer") {
    if (offset < -1e-7) { nx = -nx; ny = -ny; offset = -offset; }
    else if (Math.abs(offset) <= 1e-7 && nx < 0) { nx = -nx; ny = -ny; }
  } else if (side === "inner") {
    if (offset > 1e-7) { nx = -nx; ny = -ny; offset = -offset; }
  } else if (side === "right") {
    if (nx < 0) { nx = -nx; ny = -ny; offset = -offset; }
  } else if (side === "left") {
    if (nx > 0) { nx = -nx; ny = -ny; offset = -offset; }
  } else if (side === "nose") {
    if (ny > 0) { nx = -nx; ny = -ny; offset = -offset; }
  } else if (side === "tail") {
    if (ny < 0) { nx = -nx; ny = -ny; offset = -offset; }
  }
  return { n: [nx, ny], offset };
}

export function extractJson(raw) {
  if (typeof raw === "object" && raw !== null) return raw;
  const text = String(raw || "").trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("JSON_NOT_FOUND:No JSON object found in response");
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch (e) {
    throw new Error(`JSON_PARSE_ERROR:${e.message}`);
  }
}

export function compileSubmission(raw, meta = {}) {
  let spec;
  try {
    spec = extractJson(raw);
  } catch (e) {
    return { ok: false, code: e.message.split(":")[0], error: e.message };
  }
  if (!spec || typeof spec !== "object") {
    return { ok: false, code: "INVALID_SCHEMA", error: "Root must be a JSON object" };
  }

  const landscape = Boolean(spec.landscape);
  const name = String(spec.name || meta.model || "LLM Plane").slice(0, 48).trim() || "LLM Plane";
  const reasoning = typeof spec.reasoning === "string" ? spec.reasoning.slice(0, 600) : "";

  const rawFolds = Array.isArray(spec.folds) ? spec.folds : Array.isArray(spec.actions) ? spec.actions : null;
  if (!rawFolds || rawFolds.length === 0) {
    return { ok: false, code: "EMPTY_FOLDS", error: "Spec must include a non-empty `folds` array" };
  }

  const actions = [];
  let liveSheet = blank(landscape);
  let keelCount = 0;
  let maxKeelMm = 0;

  const pushAndApply = (act) => {
    actions.push(act);
    liveSheet = fold(liveSheet, act, 1);
  };

  try {
    for (let i = 0; i < rawFolds.length; i++) {
      const f = rawFolds[i];
      if (!f || typeof f !== "object") throw new Error(`INVALID_FOLD:Fold #${i + 1} must be an object`);
      const b = sheetBounds(liveSheet);
      const scope = f.scope === "wings_only" ? "wings_only" : undefined;

      if (f.type === "keel") {
        keelCount++;
        const hMm = num(f.height_mm ?? (f.height != null ? f.height * 1000 : NaN), `folds[${i}].height_mm`);
        const nMm = f.nose_height_mm != null
          ? num(f.nose_height_mm, `folds[${i}].nose_height_mm`)
          : f.noseHeight != null ? num(f.noseHeight, `folds[${i}].noseHeight`) * 1000 : hMm;
        const deg = num(f.dihedral_deg ?? f.angle ?? 6, `folds[${i}].dihedral_deg`);

        if (hMm < LIMITS.minKeelMm || hMm > LIMITS.maxKeelMm) {
          throw new Error(`INVALID_KEEL_HEIGHT:Keel height_mm (${hMm}) must be between ${LIMITS.minKeelMm} and ${LIMITS.maxKeelMm} mm`);
        }
        if (nMm < 0 || nMm > hMm + 1e-6) {
          throw new Error(`INVALID_KEEL_NOSE:nose_height_mm (${nMm}) must be between 0 and height_mm (${hMm})`);
        }
        if (deg < -30 || deg > 45) {
          throw new Error(`INVALID_DIHEDRAL:dihedral_deg (${deg}) must be between -30 and +45 deg`);
        }
        maxKeelMm = Math.max(maxKeelMm, hMm);
        pushAndApply({ type: "keel", height: hMm / 1000, noseHeight: nMm / 1000, angle: deg });
      } else if (f.type === "nose_corner") {
        // Relative fold: fold both front corners inward from current nose yMin to depth_mm down the outer edge
        const depthMm = num(f.depth_mm ?? 95, `folds[${i}].depth_mm`);
        const insetMm = num(f.inset_mm ?? 0, `folds[${i}].inset_mm`);
        const angle = num(f.angle_deg ?? 180, `folds[${i}].angle_deg`);
        const c = pointsToCrease([insetMm, b.yMin * 1000], [b.halfSpan * 1000, b.yMin * 1000 + depthMm], "outer");
        pushAndApply({ n: c.n, offset: c.offset, angle, ...(scope ? { scope } : {}) });
        pushAndApply({ n: [-c.n[0], c.n[1]], offset: c.offset, angle, ...(scope ? { scope } : {}) });
      } else if (f.type === "nose_tuck") {
        // Relative horizontal fold at `fraction` (0.05..0.6) of current length from nose
        const frac = clamp(num(f.fraction ?? 0.25, `folds[${i}].fraction`), 0.05, 0.65);
        const angle = num(f.angle_deg ?? 180, `folds[${i}].angle_deg`);
        const yMm = (b.yMin + b.length * frac) * 1000;
        const c = pointsToCrease([-b.halfSpan * 1000, yMm], [b.halfSpan * 1000, yMm], "nose");
        pushAndApply({ n: c.n, offset: c.offset, angle, ...(scope ? { scope } : {}) });
      } else if (f.type === "wing_sweep") {
        // Relative fold from current nose apex to (tail_x_mm, yMax)
        const tailX = num(f.tail_x_mm ?? b.halfSpan * 650, `folds[${i}].tail_x_mm`);
        const noseX = num(f.nose_x_mm ?? 0, `folds[${i}].nose_x_mm`);
        const angle = num(f.angle_deg ?? 180, `folds[${i}].angle_deg`);
        const c = pointsToCrease([noseX, b.yMin * 1000], [tailX, b.yMax * 1000], "outer");
        pushAndApply({ n: c.n, offset: c.offset, angle, ...(scope ? { scope } : {}) });
        pushAndApply({ n: [-c.n[0], c.n[1]], offset: c.offset, angle, ...(scope ? { scope } : {}) });
      } else if (f.type === "winglet") {
        // Relative outboard wingtip fold at span_pct (0.45..0.95) of symmetric min half-span (wings_only!)
        const pct = clamp(num(f.span_pct ?? 0.8, `folds[${i}].span_pct`), 0.45, 0.95);
        const angle = num(f.angle_deg ?? 70, `folds[${i}].angle_deg`);
        const off = Math.min(Math.abs(b.xMin), Math.abs(b.xMax)) * pct;
        pushAndApply({ n: [1, 0], offset: off, angle, scope: "wings_only" });
        pushAndApply({ n: [-1, 0], offset: off, angle, scope: "wings_only" });
      } else if (f.type === "elevon") {
        // Physically foldable angled outer trailing-edge elevon guaranteed outboard of every keel point!
        const pct = clamp(num(f.chord_pct ?? 0.72, `folds[${i}].chord_pct`), 0.25, 0.92);
        const angle = num(f.angle_deg ?? 6, `folds[${i}].angle_deg`);
        const pts = liveSheet.flat();
        const rPts = pts.filter((p) => p[0] > 0.004 && p[2] > -0.002);
        const lPts = pts.filter((p) => p[0] < -0.004 && p[2] > -0.002);
        const kPts = pts.filter((p) => Math.abs(p[0]) <= 0.004 || p[2] <= -0.002);
        let nx = 0.45, ny = Math.sqrt(1 - nx * nx), off = null;
        for (const tryNx of [0.45, 0.72, 0.9]) {
          const tryNy = Math.sqrt(1 - tryNx * tryNx);
          const dMaxR = rPts.length ? Math.max(...rPts.map((p) => tryNx * p[0] + tryNy * p[1])) : -1e9;
          const dMaxL = lPts.length ? Math.max(...lPts.map((p) => -tryNx * p[0] + tryNy * p[1])) : -1e9;
          const dMax = Math.min(dMaxR, dMaxL);
          const dKeel = kPts.length ? Math.max(...kPts.map((p) => tryNx * Math.abs(p[0]) + tryNy * p[1])) : -1e9;
          if (dMax > dKeel + 0.005) {
            nx = tryNx; ny = tryNy;
            off = dKeel + (dMax - dKeel) * pct;
            break;
          }
        }
        if (off === null) throw new Error("CREASE_MISSES_SHEET:Elevon cannot clear keel on this narrow wing");
        pushAndApply({ n: [nx, ny], offset: off, angle, scope: "right_wing" });
        pushAndApply({ n: [-nx, ny], offset: off, angle, scope: "left_wing" });
      } else {
        // Standard crease (`from_mm`/`to_mm` or native `n`/`offset`)
        const angle = num(f.angle_deg ?? f.angle, `folds[${i}].angle_deg`);
        if (angle === 0 || angle < -180 || angle > 180) {
          throw new Error(`INVALID_ANGLE:angle_deg (${angle}) must be non-zero in [-180, 180]`);
        }
        let n, offset;
        if (f.from_mm && f.to_mm) {
          const c = pointsToCrease(f.from_mm, f.to_mm, f.side || "outer");
          n = c.n;
          offset = c.offset;
        } else if (Array.isArray(f.n) && f.n.length === 2 && f.offset != null) {
          const nx = num(f.n[0], `folds[${i}].n[0]`);
          const ny = num(f.n[1], `folds[${i}].n[1]`);
          const l = Math.hypot(nx, ny);
          if (l < 1e-6) throw new Error(`INVALID_NORMAL:folds[${i}].n cannot be zero`);
          n = [nx / l, ny / l];
          offset = num(f.offset, `folds[${i}].offset`);
        } else {
          throw new Error(`INVALID_CREASE:Fold #${i + 1} needs from_mm & to_mm (or a relative type)`);
        }

        pushAndApply({ n, offset, angle, ...(scope ? { scope } : {}) });
        if (f.mirror && Math.abs(n[0]) > 1e-5) {
          pushAndApply({ n: [-n[0], n[1]], offset, angle, ...(scope ? { scope } : {}) });
        }
      }
    }
  } catch (e) {
    const msg = e.message || String(e);
    const code = msg.includes(":")
      ? msg.split(":")[0]
      : msg.includes("misses")
        ? "CREASE_MISSES_SHEET"
        : msg.includes("Seam")
          ? "SEAM_GAP"
          : "GEOMETRY_ERROR";
    return { ok: false, code, error: msg };
  }

  if (actions.length > LIMITS.maxFolds) {
    return { ok: false, code: "TOO_MANY_FOLDS", error: `Expanded fold count (${actions.length}) exceeds max ${LIMITS.maxFolds}` };
  }
  if (keelCount === 0 || maxKeelMm < LIMITS.minKeelMm) {
    return { ok: false, code: "NO_KEEL", error: `Plane must include a pinchable center keel with height_mm >= ${LIMITS.minKeelMm} mm` };
  }

  const rawSh = spec.shaping || {};
  const camber = clamp(Number(rawSh.camber ?? 1.0) || 0, LIMITS.camber[0], LIMITS.camber[1]);
  const reflex = clamp(Number(rawSh.reflex ?? 1.5) || 0, LIMITS.reflex[0], LIMITS.reflex[1]);
  const washout = clamp(Number(rawSh.washout ?? rawSh.washout_deg ?? 0) || 0, LIMITS.washout[0], LIMITS.washout[1]);
  const sealed = Boolean(rawSh.sealed);

  let frames;
  try {
    frames = replay(actions, landscape);
    check(frames.at(-1));
  } catch (e) {
    const msg = e.message || String(e);
    const code = msg.includes("misses") ? "CREASE_MISSES_SHEET" : msg.includes("Seam") ? "SEAM_GAP" : msg.includes("Area") ? "AREA_MISMATCH" : "GEOMETRY_ERROR";
    return { ok: false, code, error: `Origami geometry failed: ${msg}` };
  }

  const audit = foldAudit(actions, 102, LIMITS.maxLayers, 8, landscape);
  if (!audit.foldable) {
    return {
      ok: false,
      code: audit.maxLayers > LIMITS.maxLayers ? "TOO_MANY_LAYERS" : "UNFOLDABLE_FLAP",
      error: `Fold audit failed: ${audit.reason || "exceeds physical paper stack limits"} (max ${audit.maxLayers} ply)`,
      audit,
    };
  }

  const entry = {
    id: meta.id || (Math.abs(hashString(name + JSON.stringify(actions))) % 900000) + 10000,
    name,
    model: meta.model || name,
    color: meta.color || "#6366f1",
    landscape,
    actions,
    shaping: { camber, reflex, washout, sealed },
    maxLayers: audit.maxLayers,
    keelMm: maxKeelMm,
    reasoning,
    archetype: "llm-bench",
  };

  return { ok: true, entry, audit, sheet: frames.at(-1) };
}

/**
 * Geometry inspector tool for Agentic LLMs: returns exact current bounds, wingspan,
 * chord, area, aspect ratio, mass, and static margin without spending a flight sim.
 */
export function inspectGeometry(raw) {
  const compiled = compileSubmission(raw);
  if (!compiled.ok) return { ok: false, code: compiled.code, error: compiled.error };
  const b = airframe(compiled.entry);
  const bounds = sheetBounds(compiled.sheet);
  let sumA = 0, sumAx = 0;
  for (const p of b.patches || []) { sumA += p.a || 0; sumAx += (p.a || 0) * (p.r?.[0] || 0); }
  const staticMarginMm = sumA > 0 ? +(-(sumAx / sumA) * 1000).toFixed(1) : 0;
  return {
    ok: true,
    name: compiled.entry.name,
    folds: compiled.entry.actions.length,
    maxLayers: compiled.entry.maxLayers,
    keelMm: compiled.entry.keelMm,
    boundsMm: {
      xMin: +(bounds.xMin * 1000).toFixed(1),
      xMax: +(bounds.xMax * 1000).toFixed(1),
      yMin: +(bounds.yMin * 1000).toFixed(1),
      yMax: +(bounds.yMax * 1000).toFixed(1),
    },
    wingspanMm: +(b.spans[1] * 1000).toFixed(0),
    lengthMm: +(b.spans[0] * 1000).toFixed(0),
    areaCm2: +(b.area * 1e4).toFixed(0),
    aspectRatio: +b.ar.toFixed(2),
    staticMarginMm,
  };
}

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}
