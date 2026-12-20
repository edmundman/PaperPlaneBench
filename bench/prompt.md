# PaperPlaneBench — Paper Airplane Design Challenge

Design a hand-foldable paper airplane from a single flat sheet of A4 paper. Your design is folded sequentially in an 3D origami engine and flown in a flexible-paper aerodynamics simulator (wing bending, buckling, Blasius skin friction, camber/reflex/washout hand-shaping, ground effect, and crosswinds).

## Coordinate System (millimetres)
- **Portrait A4 (`"landscape": false`)**: `x ∈ [-105, +105] mm`, `y ∈ [-148.5, +148.5] mm`.
- **Landscape A4 (`"landscape": true`)**: `x ∈ [-148.5, +148.5] mm`, `y ∈ [-105, +105] mm`.
- **Nose** is at negative `y`. **Tail** is at positive `y`. `+z` is **UP** (`180` folds flat onto top; `-180` tucks underneath).

## Hard Physical Rules (Pass / Fail)
1. **Valid JSON** matching the schema below.
2. **Maximum 12 expanded folds** (`mirror: true` and symmetric relative folds count as 2 folds).
3. **Mandatory pinchable center keel**: Include one `"type": "keel"` fold with `height_mm ∈ [12, 45]` mm, `nose_height_mm ∈ [0, height_mm]`, `dihedral_deg ∈ [-30, +45]`. Put flat `180°` nose/wing folds *before* the keel, and 3D winglets/elevons *after* the keel.
4. **Hand-foldable stack**: Maximum `10` overlapping layers (`ply`) at any crease, minimum non-keel flap depth `≥ 6 mm` and at least 4 times stack thickness for flat folds or 6 times for other folds (76 µm humid, 120 µm record, 102 µm otherwise, checked at the thickest requested stock). Leave at least 20 mm of wing at the keel (avoid tiny micro-slivers on thick stacks), and every crease must intersect the current sheet cleanly.
5. **Realistic hand shaping**: `camber ∈ [-3, +5]` deg, `reflex ∈ [-2, +6]` deg (use `reflex` for trailing-edge up-elevator trim!), `washout_deg ∈ [-8, +8]` deg (positive twists wingtips nose-down to prevent tip stall), `sealed` (`true` = sealed spine).

## Fold Primitives (Mix & Match Freely!)
You can use **relative primitives** (auto-computed from the live folded sheet — avoids off-sheet coordinate errors!) AND/OR exact **`crease`** folds:
- `{"type": "nose_corner", "depth_mm": 100, "inset_mm": 0, "angle_deg": 180}` — symmetric front corner fold (2 folds).
- `{"type": "nose_tuck", "fraction": 0.25, "angle_deg": 180}` — horizontal nose tuck at `fraction` (`0.05..0.65`) of current length (1 fold).
- `{"type": "wing_sweep", "tail_x_mm": 45, "nose_x_mm": 0, "angle_deg": 180}` — symmetric swept leading-edge fold from nose apex to `tail_x_mm` at tail (2 folds).
- `{"type": "keel", "height_mm": 18, "nose_height_mm": 5, "dihedral_deg": 6}` — mandatory pinchable center keel (1 fold).
- `{"type": "winglet", "span_pct": 0.82, "angle_deg": 70}` — symmetric outboard winglet after keel, `wings_only` (2 folds).
- `{"type": "crease", "from_mm": [0, -148.5], "to_mm": [105, -43.5], "angle_deg": 180, "mirror": true, "side": "outer"}` — exact custom flat crease (put flat `180°` creases *before* `keel`).

## Example JSON
```json
{
  "name": "Swept Cruiser",
  "reasoning": "Double-folded leading edge with tapered keel, subtle reflex, and tip washout.",
  "landscape": false,
  "shaping": { "camber": 1.2, "reflex": 2.0, "washout_deg": 2.0, "sealed": true },
  "folds": [
    { "type": "nose_corner", "depth_mm": 105, "angle_deg": 180 },
    { "type": "wing_sweep", "tail_x_mm": 55, "angle_deg": 180 },
    { "type": "keel", "height_mm": 18, "nose_height_mm": 5, "dihedral_deg": 6 },
    { "type": "winglet", "span_pct": 0.82, "angle_deg": 65 }
  ]
}
```
