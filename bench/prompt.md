# PaperPlaneBench — Paper Airplane Design Challenge

Design a hand-foldable paper airplane from a single flat sheet of A4 paper. Your design will be folded sequentially in an exact 3D origami engine and flown in a realistic flexible-paper aerodynamics simulator (with wing bending, buckling, skin friction, induced drag, ground effect, and crosswinds).

## Coordinate System (millimetres)
- **Portrait A4 (`"landscape": false`)**: `x ∈ [-105, +105] mm` (width 210 mm), `y ∈ [-148.5, +148.5] mm` (length 297 mm).
- **Landscape A4 (`"landscape": true`)**: `x ∈ [-148.5, +148.5] mm` (width 297 mm), `y ∈ [-105, +105] mm` (length 210 mm).
- **Nose** is at negative `y` (`-148.5` portrait, `-105` landscape). **Tail** is at positive `y`.
- `+z` is **UP** (positive `angle_deg` folds upward; `180` folds flat onto the top surface; `-180` tucks flat underneath).

## Hard Physical Rules (Pass / Fail)
1. **Valid JSON** matching the schema below (return ONLY the JSON object).
2. **Maximum 12 folds** (note: `"mirror": true` counts as 2 folds, left + right).
3. **Mandatory pinchable center keel**: You MUST include one `"type": "keel"` fold with `height_mm` between `12` and `45` mm (so a human can grip and throw it). Put flat `180°` nose/corner folds *before* the keel, and 3D winglet/elevon bends *after* the keel.
4. **Hand-foldable stack**: Maximum `10` overlapping paper layers (`ply`) at any crease, and every crease must intersect the current sheet cleanly without seam gaps.
5. **Realistic hand shaping**: `camber ∈ [-3, +5]` deg, `reflex ∈ [-2, +6]` deg, `sealed` (`true` = center spine tape/lock, `false` = unsealed).

## Physics Tips
- **Center of Gravity (CG)** must sit forward of the aerodynamic center of lift (layer paper near the nose via `180°` nose folds or a horizontal nose tuck) or the plane will pitch up and stall.
- **Excessive forward CG** causes nosedives unless balanced with slight positive `reflex` (`+1.5°` to `+4°`) or small upward trailing-edge elevons.
- **High-speed throws (28–34 m/s)** generate huge aerodynamic loads: wide, thin wings will **buckle**. Compact swept delta wings with multi-layer leading edges and a tapered keel (`nose_height_mm < height_mm`) survive high launch speeds.
- **Hang-time / Cruiser throws (10–16 m/s)** reward higher wingspan / aspect ratio (e.g. Landscape A4) and gentle dihedral (`+4°` to `+10°`) for roll stability.

## Required JSON Schema
```json
{
  "name": "Your Plane Name",
  "reasoning": "1-2 sentence aerodynamic rationale",
  "landscape": false,
  "shaping": { "camber": 1.5, "reflex": 2.0, "sealed": false },
  "folds": [
    {
      "type": "crease",
      "from_mm": [0, -148.5],
      "to_mm": [105, -43.5],
      "angle_deg": 180,
      "mirror": true,
      "side": "outer"
    },
    {
      "type": "keel",
      "height_mm": 20,
      "nose_height_mm": 6,
      "dihedral_deg": 6
    }
  ]
}
```
- `"side"` (optional, default `"outer"`): which side of the line `from_mm → to_mm` moves (`"outer"`, `"inner"`, `"nose"`, `"tail"`, `"left"`, `"right"`).
- For a horizontal nose tuck across the front of the sheet, use `from_mm: [-105, -90]`, `to_mm: [105, -90]`, `angle_deg: 180`, `mirror: false`, `side: "nose"`.

Return **ONLY** valid JSON.
