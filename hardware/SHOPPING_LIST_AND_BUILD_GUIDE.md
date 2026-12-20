# PaperPlaneBench Dual-Wheel Launcher — Shopping List & Build Guide

> Fits all **20/20** benchmark planes (`63–287 mm` wingspan, `12–45 mm` keel depth, `2–10 ply`) and locks cleanly at **`0°, 6°, 12°, 38°, 73°`**.

---

## 1. Which Motor Should You Buy?

With **`55 mm` OD wheels**, wheel circumference is **0.173 m/rev**. Accounting for ~15–20% paper slip on EVA foam, here is how motor RPM maps to real plane exit speed:

| Benchmark Track | Target Exit Speed | Wheel RPM Needed | Suggested PWM Dial |
| :--- | :--- | :--- | :--- |
| **Everyday Cruiser** | `11 m/s` | ~`4,800–5,200 RPM` | ~`35–40%` |
| **Ceiling Cap** | `12 m/s` | ~`5,200–5,700 RPM` | ~`40–45%` |
| **Hang-Time Glider** | `15 m/s` | ~`6,500–7,200 RPM` | ~`50–55%` |
| **WR Distance (fast)** | `25–30 m/s` | ~`11,000–14,000 RPM` | ~`85–100%` |

### ✅ Best Pick: **2× RS-540 or RS-550 — 12V, 12,000–15,000 RPM (No-Load)**
- **Why:** Easy to mount (`M3` @ `25 mm` BCD), `3.175 mm` (`1/8"`) shaft, light enough for the base stand, plenty of torque to avoid bogging down on a 10-ply keel, and **easy to dial down** to `11 m/s` smoothly on a PWM knob.
- **What to avoid:** Skip high-KV/high-RPM toy motors rated at `30,000–35,000 RPM` — they draw huge current, scream indoors, and have poor low-end speed control at `11 m/s`.
- **Optional upgrade:** **2× RS-775 (12V, 10,000–12,000 RPM)** — the carriage already has `M4` @ `29 mm` BCD slots for them (just grab `5.0 mm` wheel shaft adapters instead of `3.175 mm`).

---

## 2. Complete Bill of Materials (Shopping List)

Total estimated cost: **~£30–40** (excluding filament).

### Electronics & Drive
| Qty | Item | Exact Spec / Search Term | Est. Cost |
| :---: | :--- | :--- | :---: |
| **2** | Brushed DC Motors | `RS-540` or `RS-550` **12V, 12,000–15,000 RPM** (`3.175 mm` shaft, `36 mm` OD) | £10–14 |
| **2** | Soft Foam Flywheels | **55 mm OD × 12 mm wide** EVA foam RC wheels *(soft/spongy, not hard rubber)* | £6–8 |
| **2** | Shaft Hub Adapters | **3.175 mm** shaft coupler/hub matching your wheel bore *(use `5 mm` if buying 775 motors)* | £2–4 |
| **1** | PWM Speed Controller | **12V–24V 10A–20A DC PWM** motor speed controller with dial knob *(digital % readout is nice for repeatability)* | £5–7 |
| **1** | Power Supply | **12V 5A–10A DC** wall brick (with barrel jack adapter) **OR** a **3S 11.1V LiPo** battery | £6–10 |
| **1** | Wire & Toggle Switch | `16–18 AWG` silicone wire (~1 m) + SPST rocker switch + spade/crimp connectors or solder | £2–3 |

### Fasteners (M6 / M3 Hardware)
| Qty | Item | Where It Goes |
| :---: | :--- | :--- |
| **1** | **M6 × 90 mm** bolt + **M6 nyloc nut** + 2× M6 washers | Main pivot axle through `base_stand` & `motor_carriage` |
| **1** | **M6 × 30 mm** bolt + **M6 wingnut** + 2× M6 washers | Tool-free `0°–75°` angle lock in the curved quadrant slot |
| **4** | **M3 × 10 mm** socket/pan head screws *(or M4 × 10 mm for 775)* | Bolts the 2 motors into the carriage's ±2 mm adjustment slots |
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
3. Fold a scrap 80 gsm sheet **8 plies thick** (~1.2 mm) and place it between the wheels. Slide the motors inward until the soft foam **lightly pinches** the paper without bending or buckling it (**~1.5–2.0 mm nominal gap**).
4. Tighten all 4 motor screws firmly.

### Step 3: Wire the Motors (Counter-Rotating!)
```
[12V PSU / 3S LiPo] ---> [PWM Speed Controller] ---> [Power Switch] --+--> Left Motor  (+ to red, - to black)
                                                                      +--> Right Motor (+ to black, - to red)  <-- REVERSED!
```
1. Wire both motors **in parallel** to the PWM controller output, with **opposite polarity** on one motor.
2. **Spin check at low PWM (~15%):** Looking down from the top, the **front edges** of both wheels must pull a piece of paper **forward (`+X`, away from the rear keel entry slot)**. If it pushes backward, swap both wires on the supply side (or swap the PWM output leads).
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
2. **Speed Calibration (Do Once):** Tape a `1 m` ruler behind the launcher exit. Film 5 launches at `240 fps` on your phone at a few PWM knob settings (e.g., `35%`, `45%`, `55%`). Measure how many frames the nose takes to travel `0.5 m` or `1.0 m`, compute true exit speed (`mean ± std`), and mark **`11 m/s`**, **`12 m/s`**, and **`15 m/s`** directly on the PWM dial.
3. **Run the Sim-to-Real Test:** Launch each printed Gallery plane **5×** at the same dial setting and angle, log **distance (m)** and **flight time (s)**, and report the **Spearman rank correlation ($\rho$)** vs. the simulator!
