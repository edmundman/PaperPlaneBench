# PaperPlaneBench Dual-Wheel Launcher — 3D Printing & Assembly Guide

## 1. Print-Ready STL Files (All Seated Flat at `Z = 0 mm`)
All 4 printable parts fit on any standard `220 × 220 mm` bed (Ender 3, Bambu A1/P1S, Prusa MK4):

| File | Size (mm) | Recommended Orientation | Supports | Material / Settings |
| :--- | :--- | :--- | :--- | :--- |
| `base_stand.stl` | `190 × 152 × 128` | Flat on base plate (as exported) | **None** | PLA or PETG, `0.2 mm` layer, `4` walls, `20%` gyroid |
| `wing_deck_cover.stl` | `176 × 136 × 3.5` | Flat on bed (as exported — 2 symmetric plates) | **None** | PLA or PETG, `0.2 mm` layer, `4` walls, `100%` solid |
| `control_console.stl` | `98 × 54 × 52` | Flat on open bottom (as exported) | **None** | PLA or PETG, `0.2 mm` layer, `3–4` walls, `20%` gyroid |
| `motor_carriage.stl` | `176 × 136 × 68.5` | Upright (as exported) | **Tree / Normal** (touching build plate only, under flat motor plate) | PETG or PLA+, `0.2 mm` layer, `4` walls, `25%` gyroid |

*(Tip: `base_stand.stl` has `0`, `6`, `12`, `38`, `73` engraved `1.0 mm` deep into the right tower face — hit the recessed numbers with a white paint marker or Sharpie after printing for instant high-contrast readability!)*

## 2. Hardware BOM (~£40–50)
- **2× RS-550 12V DC brushed motors, 22,000 RPM no-load** (`25 mm` M3 mounting slots). **Never run them above `65%` PWM**, and always turn the dial up slowly from `0%`.
- **2× 55 mm OD × 12 mm wide EVA foam RC wheels** + shaft hub adapters (usually `3.175 mm`; check the motor shaft)
- **1× 12V–24V 10A PWM DC motor speed controller** (with dial knob) + 12V 10A supply (or 3S LiPo)
- **Fasteners:**
  - `1× M6 × 90 mm` bolt + locknut (main pivot axle)
  - `1× M6 × 30 mm` bolt + **M6 wingnut** + washer (0°–75° angle lock)
  - `4× M3 × 10 mm` screws (motors)
  - `6× M3 × 10 mm` screws (fasten the 2 removable `wing_deck_cover.stl` plates)
  - `1× 1/4"-20` hex nut (optional — press into the base center pocket for any camera tripod)

## 3. Assembly & Calibration
1. Bolt the two motors into `motor_carriage.stl` and press on the two `55 × 12 mm` foam wheels. Slide the motors in the ±2 mm slots until the foam lightly squeezes the folded keel (the gap must be narrower than the keel, which is under `1 mm`), then tighten.
2. Wire the two motors in **parallel with opposite polarity** so both wheels spin **inward** (pulling the plane forward toward `+X`).
3. Screw on the two `wing_deck_cover.stl` plates with 6× M3 screws.
4. Drop `motor_carriage.stl` between the towers of `base_stand.stl`, insert the `M6 × 90 mm` pivot bolt, and install the `M6 × 30 mm` + wingnut through the curved `0°–75°` quadrant slot.
5. **Benchmark Angle Presets:** Loosen the M6 wingnut and align the lock bolt with the engraved numbers: **`6`** (Ceiling Cap), **`12`** (Everyday Cruiser), **`38`** (WR Distance), **`73`** (Hang-Time).
6. **Velocity Calibration:** Film 5 test shots at `240 fps` in front of a `1 m` ruler to mark exact PWM dial positions for `11 m/s`, `12 m/s`, and `15 m/s` (expect about `24%`, `26%` and `32%`).
