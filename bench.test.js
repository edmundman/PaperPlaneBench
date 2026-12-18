import test from "node:test";
import assert from "node:assert/strict";
import { compileSubmission } from "./bench/schema.js";
import { judgeSubmission } from "./bench/judge.js";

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

test("PaperPlaneBench compiles mm JSON and runs realistic flexible-paper flight", () => {
  const res = judgeSubmission(
    {
      name: "Test Swept Dart",
      landscape: false,
      shaping: { camber: 1.0, reflex: 2.0, sealed: false },
      folds: [
        { type: "crease", from_mm: [0, -148.5], to_mm: [105, -43.5], angle_deg: 180, mirror: true },
        { type: "crease", from_mm: [0, -148.5], to_mm: [105, 80], angle_deg: 180, mirror: true },
        { type: "keel", height_mm: 18, nose_height_mm: 5, dihedral_deg: 6 },
      ],
    },
    { tracks: ["cruiser"], quick: true },
  );
  assert.equal(res.ok, true);
  assert.equal(res.entry.actions.length, 5);
  assert.ok(res.tracks.cruiser.meanDist > 5);
  assert.ok(res.compositeScore > 0);
});
