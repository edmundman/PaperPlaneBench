# PaperPlaneBench Dual-Wheel Launcher — Shopping List & Build Guide

> Fits all **20/20** benchmark planes (`63–287 mm` wingspan, `12–45 mm` keel depth, `2–10 ply`) and locks cleanly at **`0°, 6°, 12°, 38°, 73°`**.

---

## 1. The Motors: 2× RS-550, 12 V, 22,000 RPM

This build uses two **RS-550 12 V, 22,000 RPM (no-load)** brushed motors (sold for cordless drills and screwdrivers). They mount in the carriage's `M3` @ `25 mm` slots.

They spin much faster than the launcher needs, so the useful range is the **lower half of the dial**. Predicted settings for a Classic Dart with `55 mm` wheels, from the simulated launcher ([bench/LAUNCHER.md](../bench/LAUNCHER.md)):

| Benchmark Track | Target Exit Speed | Wheel RPM | Starting PWM Dial |
| :--- | :--- | :--- | :--- |
| **Everyday Cruiser** | `11 m/s` | ~`4,800 RPM` | ~`24%` |
| **Ceiling Cap** | `12 m/s` | ~`5,300 RPM` | ~`26%` |
| **Hang-Time Glider** | `15 m/s` | ~`6,500 RPM` | ~`32%` |
| **WR Distance (fast)** | `25 m/s` | ~`10,800 RPM` | ~`52%` |

These are predictions, not measurements. Confirm them with the speed calibration in section 4. The dart probably can't go much faster than `25 m/s`, because its tapered keel limits the grip.

### ⚠️ Running these motors safely
- **Never go above `65%` on the dial.** At full speed the wheel rims would reach about `63 m/s`, and foam wheels can come apart.
- **Always start from `0%` and turn the dial up slowly.** Starting suddenly can draw tens of amps, more than the supply or controller can give.
- **Wear eye protection**, and keep fingers, hair and sleeves away from the wheels.

---

## 2. Complete Bill of Materials (Shopping List)

Total estimated cost: **~£40–50** (excluding filament).

### Electronics & Drive
| Qty | Item | Exact Spec / Search Term | Est. Cost |
| :---: | :--- | :--- | :---: |
| **2** | Brushed DC Motors | `RS-550` **12V, 22,000 RPM** (`25 mm` M3 mounting holes; measure the shaft, usually `3.175 mm`) | £18–21 |
| **2** | Soft Foam Flywheels | **55 mm OD × 12 mm wide** EVA foam RC wheels *(soft/spongy, not hard rubber)* | £6–8 |
| **2** | Shaft Hub Adapters | **3.175 mm** shaft coupler/hub matching your wheel bore *(check it against the motor shaft)* | £2–4 |
| **1** | PWM Speed Controller | **12V–24V 10A–20A DC PWM** motor speed controller with dial knob *(digital % readout is nice for repeatability)* | £5–7 |
| **1** | Power Supply | **12V 10A DC** supply (with barrel jack adapter) **OR** a **3S 11.1V LiPo** battery | £6–10 |
| **1** | Wire & Toggle Switch | `16–18 AWG` silicone wire (~1 m) + SPST rocker switch + spade/crimp connectors or solder | £2–3 |

### Fasteners (M6 / M3 Hardware)
| Qty | Item | Where It Goes |
| :---: | :--- | :--- |
| **1** | **M6 × 90 mm** bolt + **M6 nyloc nut** + 2× M6 washers | Main pivot axle through `base_stand` & `motor_carriage` |
| **1** | **M6 × 30 mm** bolt + **M6 wingnut** + 2× M6 washers | Tool-free `0°–75°` angle lock in the curved quadrant slot |
| **4** | **M3 × 10 mm** socket/pan head screws | Bolts the 2 motors into the carriage's ±2 mm adjustment slots |
| **6** | **M3 × 10 mm** socket/pan head screws | Fastens the 2 removable `wing_deck_cover` plates to the carriage |
| **1** | **1/4"-20 hex nut** *(optional)* | Drops into the center hex pocket on `base_stand` for camera tripod mounting |
| **4** | Self-adhesive rubber feet *(optional)* | Corners of `base_stand` to prevent tabletop vibration |

### 3D-Printed Parts (Already Exported & Seated Flat at `Z = 0`)
| Qty | File | Dimensions (mm) | Supports | Recommended Settings |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `base_stand.stl` | `190 × 152 × 128` | **None** | PLA/PETG, `0.2 mm`, `4 walls`, `20% gyroid` |
| **1** | `wing_deck_cover.stl` | `176 × 136 × 3.5` *(2 plates)* | **None** | PLA/PETG, `0.2 mm`, `4 walls`, `100% infill` |
| **1** | `motor_carriage.stl` | `176 × 136 × 68.5` | **Tree / Normal** *(build plate only)* | PETG/PLA+, `0.2 mm`, `4 walls`, `25% gyroid` |

---

## 3. Step-by-Step Build Guide

### Step 1: Prep the Prints
1. Remove supports from under the flat motor plate of `motor_carriage.stl`.
2. *(Optional)* Fill the recessed **`0`, `6`, `12`, `38`, `73`** numbers on `base_stand.stl` with a white paint marker or nail polish so they read clearly at a glance.
3. Test-fit the **M6** bolts through the pivot and lock slot — run a `6.2 mm` drill bit through if elephant's foot made them tight.

### Step 2: Mount Motors & Set the Keel Pinch Gap
1. Bolt both motors under `motor_carriage.stl` with `4× M3 × 10 mm` screws (leave them slightly snug so they can still slide laterally in the ±2 mm slots).
2. Press the `55 × 12 mm` foam wheels onto the shafts with the `3.175 mm` hubs, making sure the wheels sit inside the bay with **~1.5–2.0 mm** clearance above the lower plate and below the top deck.
3. Set the gap with the power **off**, using the keel of the plane you'll launch. Slide the motors inward until the foam **lightly squeezes** the keel and the wheels turn when you pull it through, without creasing the paper. The gap must be **narrower than the folded keel**: 8 plies of 80 gsm paper are only about `0.8 mm`, so a `1.5–2 mm` gap would not grip. Reset it when you change to a plane with a thicker or thinner keel.
4. Tighten all 4 motor screws firmly.

### Step 3: Wire the Motors (Counter-Rotating!)
```
[12V PSU / 3S LiPo] ---> [PWM Speed Controller] ---> [Power Switch] --+--> Left Motor  (+ to red, - to black)
                                                                      +--> Right Motor (+ to black, - to red)  <-- REVERSED!
```
1. Wire both motors **in parallel** to the PWM controller output, with **opposite polarity** on one motor.
2. **Spin check at low PWM (~10%):** Looking down from the top, the **front edges** of both wheels must pull a piece of paper **forward (`+X`, away from the rear keel entry slot)**. If it pushes backward, swap both wires on the supply side (or swap the PWM output leads).
3. Zip-tie the motor leads neatly along the side wall so nothing can dangle into the wheels or get snagged by a tilting keel.

### Step 4: Attach the Slotted Top Wing-Deck
1. Screw both `wing_deck_cover.stl` plates onto the top of `motor_carriage.stl` using `6× M3 × 10 mm` screws.
2. Verify the central `6.5 mm` keel slot runs straight and unobstructed from the rear entry funnel all the way out the front.

### Step 5: Assemble the Tilt Stand
1. Drop the narrow rear spine of `motor_carriage.stl` between the twin towers of `base_stand.stl`.
2. Slide the **`M6 × 90 mm` bolt** through both towers and carriage pivot ears; snug the nyloc nut just tight enough to pivot smoothly with zero wobble.
3. Slide the **`M6 × 30 mm` bolt** through the curved quadrant slot and rear lock arm; attach washer + **M6 wingnut**.

---

## 4. Benchmark Calibration (For the NeurIPS Paper)

1. **Angle Presets:** Loosen the M6 wingnut and align the lock bolt with the engraved notches:
   - **`6`** → Indoor Ceiling Cap (`≤ 2.8 m`)
   - **`12`** → Everyday Cruiser (`80 gsm`)
   - **`38`** → World-Record Distance (`100 gsm`)
   - **`73`** → Hang-Time Glider (`80 gsm`)
2. **Speed Calibration (Do Once):** Tape a `1 m` ruler behind the launcher exit. Film 5 launches at `240 fps` on your phone at a few PWM knob settings (e.g., `20%`, `30%`, `40%`, `50%`). Measure how many frames the nose takes to travel `0.5 m` or `1.0 m`, compute true exit speed (`mean ± std`), and mark **`11 m/s`**, **`12 m/s`**, and **`15 m/s`** directly on the PWM dial.
3. **Check the Dart's Power Cliff:** Fly the Classic Dart at `12°` and `20, 25, 30, 33, 36, 40%`. The simulator predicts distance peaks near `33%`, then drops as the paper bends and the plane loops.
4. **Run the Sim-to-Real Test:** Launch each printed Gallery plane **5×** at the same dial setting and angle, log **distance (m)** and **flight time (s)**, and report the **Spearman rank correlation ($\rho$)** vs. the simulator!
