import test from "node:test";
import assert from "node:assert/strict";
import { compileSubmission, inspectGeometry } from "./bench/schema.js";
import { judgeSubmission, ALL_TRACKS } from "./bench/judge.js";
import { buildPrintableSvg } from "./bench/export-svg.js";
import { buildFeedbackSvg } from "./bench/render-feedback.mjs";

const RELATIVE_SAMPLE = {
  name: "Relative Winglet Cruiser",
  landscape: false,
  shaping: { camber: 1.2, reflex: 2.0, washout_deg: 2.5, sealed: true },
  folds: [
    { type: "nose_corner", depth_mm: 105, angle_deg: 180 },
    { type: "wing_sweep", tail_x_mm: 60, angle_deg: 180 },
    { type: "keel", height_mm: 18, nose_height_mm: 5, dihedral_deg: 6 },
    { type: "winglet", span_pct: 0.82, angle_deg: 65 },
  ],
};

const SAMPLE = {
  name: "Test Swept Dart",
  landscape: false,
  shaping: { camber: 1.0, reflex: 2.0, sealed: false },
  folds: [
    { type: "crease", from_mm: [0, -148.5], to_mm: [105, -43.5], angle_deg: 180, mirror: true },
    { type: "crease", from_mm: [0, -148.5], to_mm: [105, 80], angle_deg: 180, mirror: true },
    { type: "keel", height_mm: 18, nose_height_mm: 5, dihedral_deg: 6 },
  ],
};

test("PaperPlaneBench rejects invalid JSON, missing keel, and off-sheet creases", () => {
  assert.equal(compileSubmission("not json").code, "JSON_NOT_FOUND");
  assert.equal(
    compileSubmission({
      name: "No Keel",
      folds: [{ type: "crease", from_mm: [0, -148.5], to_mm: [105, -43.5], angle_deg: 180, mirror: true }],
    }).code,
    "NO_KEEL",
  );
  assert.equal(
    compileSubmission({
      name: "Off Sheet",
      folds: [
        { type: "crease", from_mm: [300, -100], to_mm: [300, 100], angle_deg: 180, mirror: false },
        { type: "keel", height_mm: 18, nose_height_mm: 6, dihedral_deg: 6 },
      ],
    }).code,
    "CREASE_MISSES_SHEET",
  );
});

test("PaperPlaneBench scores all 7 tracks (3 core + 4 challenges) with aero telemetry", () => {
  const res = judgeSubmission(SAMPLE, { tracks: ALL_TRACKS, quick: true, keepSamplePath: true });
  assert.equal(res.ok, true);
  assert.equal(Object.keys(res.tracks).length, 7);
  assert.ok(res.tracks.cruiser.meanDist > 5);
  assert.ok(typeof res.tracks.cruiser.cgAreaOffsetMm === "number");
  assert.ok(typeof res.tracks.cruiser.rangeToPeakRatio === "number");
  assert.ok(res.tracks.tail_payload.massG > res.tracks.cruiser.massG);
  assert.ok(res.tracks.humid_thin.massG < res.tracks.cruiser.massG);
  assert.ok(Array.isArray(res.tracks.cruiser.samplePath));
});

test("PaperPlaneBench generates printable 1:1 A4 SVG and 3-view multimodal feedback SVG", () => {
  const res = judgeSubmission(SAMPLE, { tracks: ["cruiser"], quick: true, keepSamplePath: true });
  const a4 = buildPrintableSvg(res.entry);
  assert.ok(a4.includes('width="210mm"') && a4.includes("50 mm scale check"));
  const fb = buildFeedbackSvg(res.entry, res.tracks.cruiser);
  assert.ok(fb.includes("1. A4 Crease Pattern") && fb.includes("3. Flight Trajectory"));
});

test("PaperPlaneBench supports relative fold primitives, wings_only scope, washout, and inspectGeometry", () => {
  const geom = inspectGeometry(RELATIVE_SAMPLE);
  assert.equal(geom.ok, true);
  assert.equal(geom.folds, 7);
  assert.ok(geom.wingspanMm > 60 && geom.wingspanMm < 220);
  const res = judgeSubmission(RELATIVE_SAMPLE, { tracks: ["cruiser"], quick: true });
  assert.equal(res.ok, true);
  assert.equal(res.entry.shaping.washout, 2.5);
  assert.ok(res.tracks.cruiser.meanDist > 5);
});
