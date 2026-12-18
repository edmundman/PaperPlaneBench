// OrigamiBench JSON Schema Converter & Validator
// Converts intuitive mm-based LLM plane specifications into OrigamiRL sheet.js actions.

import { replay, check, blank } from "../sim/sheet.js";
import { foldAudit } from "../sim/stack.js";

export const LIMITS = {
  maxFolds: 12,
  maxLayers: 10,
  minKeelMm: 12,
  maxKeelMm: 45,
  camber: [-3, 5],
  reflex: [-2, 6],
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function num(v, name) {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`INVALID_NUMBER:${name}`);
  return n;
}

/**
 * Convert a single crease defined by two 2D points (in mm on the A4 sheet)
 * into a unit normal `n` and signed `offset` (in metres) for sheet.js.
 *
 * By default (`side: "outer"`), the normal points AWAY from the sheet center (0, 0)
 * so the smaller outer corner/wingtip is the moving side — matching human folding intuition.
 */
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

  // Candidate unit normal perpendicular to the line
  let nx = -dy / len;
  let ny = dx / len;
  let offset = nx * x1 + ny * y1;

  // Choose orientation so the intended side moves (n·p > offset is the moving side)
  if (side === "outer") {
    // Normal points away from origin (0,0), so offset >= 0 (unless line passes through origin)
    if (offset < -1e-7) {
      nx = -nx;
      ny = -ny;
      offset = -offset;
    } else if (Math.abs(offset) <= 1e-7 && nx < 0) {
      nx = -nx;
      ny = -ny;
    }
  } else if (side === "inner") {
    if (offset > 1e-7) {
      nx = -nx;
      ny = -ny;
      offset = -offset;
    }
  } else if (side === "right") {
    if (nx < 0) {
      nx = -nx;
      ny = -ny;
      offset = -offset;
    }
  } else if (side === "left") {
    if (nx > 0) {
      nx = -nx;
      ny = -ny;
      offset = -offset;
    }
  } else if (side === "nose") {
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
      offset = -offset;
    }
  } else if (side === "tail") {
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
      offset = -offset;
    }
  }
  return { n: [nx, ny], offset };
}

/**
 * Extract the first JSON object from an LLM response string (handles markdown fences).
 */
export function extractJson(raw) {
  if (typeof raw === "object" && raw !== null) return raw;
  const text = String(raw || "").trim();
  // Try fenced ```json ... ``` first
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("JSON_NOT_FOUND:No JSON object found in response");
  }
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch (e) {
    throw new Error(`JSON_PARSE_ERROR:${e.message}`);
  }
}

/**
 * Convert an OrigamiBench JSON spec into an OrigamiRL aircraft entry and validate geometry/foldability.
 */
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

  // Support either high-level `folds` array or native `actions` array
  const rawFolds = Array.isArray(spec.folds)
    ? spec.folds
    : Array.isArray(spec.actions)
      ? spec.actions
      : null;

  if (!rawFolds || rawFolds.length === 0) {
    return { ok: false, code: "EMPTY_FOLDS", error: "Spec must include a non-empty `folds` array" };
  }

  const actions = [];
  let keelCount = 0;
  let maxKeelMm = 0;

  try {
    for (let i = 0; i < rawFolds.length; i++) {
      const f = rawFolds[i];
      if (!f || typeof f !== "object") throw new Error(`INVALID_FOLD:Fold #${i + 1} must be an object`);

      if (f.type === "keel") {
        keelCount++;
        const hMm = num(f.height_mm ?? (f.height != null ? f.height * 1000 : NaN), `folds[${i}].height_mm`);
        const nMm = f.nose_height_mm != null
          ? num(f.nose_height_mm, `folds[${i}].nose_height_mm`)
          : f.noseHeight != null
            ? num(f.noseHeight, `folds[${i}].noseHeight`) * 1000
            : hMm;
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
        actions.push({
          type: "keel",
          height: hMm / 1000,
          noseHeight: nMm / 1000,
          angle: deg,
        });
      } else {
        // Crease fold (either `from_mm`/`to_mm` or native `n`/`offset`)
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
          throw new Error(`INVALID_CREASE:Fold #${i + 1} needs from_mm & to_mm (or n & offset)`);
        }

        actions.push({ n, offset, angle });
        if (f.mirror && Math.abs(n[0]) > 1e-5) {
          actions.push({ n: [-n[0], n[1]], offset, angle });
        }
      }
    }
  } catch (e) {
    const [code] = e.message.split(":");
    return { ok: false, code, error: e.message };
  }

  if (actions.length > LIMITS.maxFolds) {
    return {
      ok: false,
      code: "TOO_MANY_FOLDS",
      error: `Expanded fold count (${actions.length}) exceeds max ${LIMITS.maxFolds}`,
    };
  }
  if (keelCount === 0 || maxKeelMm < LIMITS.minKeelMm) {
    return {
      ok: false,
      code: "NO_KEEL",
      error: `Plane must include a pinchable center keel with height_mm >= ${LIMITS.minKeelMm} mm`,
    };
  }

  // Hand-shaping bounds
  const rawSh = spec.shaping || {};
  const camber = clamp(Number(rawSh.camber ?? 1.0) || 0, LIMITS.camber[0], LIMITS.camber[1]);
  const reflex = clamp(Number(rawSh.reflex ?? 1.5) || 0, LIMITS.reflex[0], LIMITS.reflex[1]);
  const sealed = Boolean(rawSh.sealed);

  // Geometric origami verification
  let frames;
  try {
    frames = replay(actions, landscape);
    check(frames.at(-1));
  } catch (e) {
    const msg = e.message || String(e);
    const code = msg.includes("misses")
      ? "CREASE_MISSES_SHEET"
      : msg.includes("Seam")
        ? "SEAM_GAP"
        : msg.includes("Area")
          ? "AREA_MISMATCH"
          : "GEOMETRY_ERROR";
    return { ok: false, code, error: `Origami geometry failed: ${msg}` };
  }

  // Physical hand-foldability audit (stack layers & turn-of-cloth)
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
    id: meta.id || Math.abs(hashString(name + JSON.stringify(actions))) % 900000 + 10000,
    name,
    model: meta.model || name,
    color: meta.color || "#6366f1",
    landscape,
    actions,
    shaping: { camber, reflex, sealed },
    maxLayers: audit.maxLayers,
    keelMm: maxKeelMm,
    reasoning,
    archetype: "llm-bench",
  };

  return { ok: true, entry, audit, sheet: frames.at(-1) };
}

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}
