# Aerodynamic validation

Independent checks of the simulator's rigid, static aerodynamics:
1. **AeroSandbox's vortex-lattice method (VLM)** run on the same folded planforms.
2. **Published low-Reynolds-number flat-plate results.** These are a sharp-edged flat-plate reference model, CL = Kp·sinα·cos²α + Kv·cosα·sin²α with CD = CDmin + CL·tanα (Traub 2023), plus the measured trends in Ananda, Sukumar & Selig (2015).

```bash
python3 -m venv bench/validation/.venv && bench/validation/.venv/bin/pip install -r bench/validation/requirements.txt
node bench/validation/export.mjs /tmp/planes.json
bench/validation/.venv/bin/python bench/validation/vlm.py /tmp/planes.json bench/validation/results.json
```

**How the numbers are produced:** `export.mjs` holds each plane at a fixed angle in a 10 m/s airflow, with the paper's flex held at zero, until the lagged pressures settle. `vlm.py` builds the wing faces' planform as an AeroSandbox wing, about the same centre of gravity and with the same reference area and chord. AeroSandbox's per-section twist went singular on these planforms, so each wing's tilt relative to the keel line is applied as an angle-of-attack offset instead. That tilt is uniform across the span on every plane except Horizon, whose tilt varies by 13.5°.

## Results (December 2026, simulator v4.2)

Since v4.2 the simulator takes wing lift from its own vortex lattice (`sim/vlm.js`): 24 spanwise strips a side, 8 chordwise panels, solved once per design as an influence matrix between the paper's wing patches. The first table checks that lattice alone, in attached flow, against AeroSandbox's VLM on the same planform. The second checks the whole flight model held at fixed angles.

**Lattice vs AeroSandbox (attached flow, small angles).** On an aspect-ratio-2 flat delta the lattice gives 2.195 per radian; AeroSandbox gives 2.193 with the same number of sections.

| Plane | Lift slope /rad (lattice / VLM) | Static margin (lattice / VLM) |
|---|---|---|
| Apex-100 | 0.54 / 0.52 | +0.041 / +0.010 |
| Horizon | 2.84 / 2.76 | +0.033 / +0.007 |
| Cloud-9 | 0.81 / 0.75 | −0.140 / −0.166 |
| Classic Dart | 1.06 / 1.02 | +0.019 / +0.001 |
| Suzanne | 1.11 / 0.97 | +0.003 / −0.011 |

**Whole model vs references.** Coefficients use the simulator's reference area (all faces, including the keel) and mean chord, area/span. Slopes are taken over 0–4° of body angle, where the wing itself sits 2–11° nose-down, so they include some nonlinear vortex lift. Static margin is −dCm/dCL in chords; positive means stable. The L/D band spans vortex-lift factors Kv = 0 to π.

| Plane | Wing AR | Lift slope /rad (ours / VLM) | Static margin (ours / VLM) | Max L/D (ours / reference) |
|---|---|---|---|---|
| Apex-100 | 0.54 | 0.68 / 0.52 | +0.071 / +0.010 | 3.25 / 2.60–3.57 |
| Horizon | 3.09 | 2.82 / 2.76 | +0.030 / +0.007 | 5.20 / 5.26–5.53 |
| Cloud-9 | 0.78 | 0.96 / 0.75 | −0.098 / −0.166 | 3.39 / 3.03–3.85 |
| Classic Dart | 0.97 | 1.23 / 1.02 | +0.050 / +0.001 | 3.96 / 3.48–4.13 |
| Suzanne | 1.23 | 1.32 / 0.97 | +0.132 / −0.011 | 3.91 / 3.38–4.01 |
| Search best WR | 0.56 | 0.75 / 0.65 | +0.059 / −0.012 | 3.30 / 2.82–3.67 |

What this shows:
- **Attached lift now matches potential flow plane by plane.** Lift slopes are within 4–8% of AeroSandbox (Suzanne 14%) and lift centres within 0.03 chord. v4.1 spread lift evenly over the paper and needed one global `shift` to correct the average plane; Suzanne came out 0.13 chord too stable.
- **The remaining stability gap is nonlinear.** The vortex-lift and separated-flow terms still act at each patch's own centre. Away from zero angle that moves the lift centre aft, so the whole model is 0.02–0.14 chord more stable than the linear VLM. Ananda et al. measured the same trend: the aerodynamic centre moves from 0.20–0.27 chord toward 0.5 as angle grows.
- **Lift and drag stay in the flat-plate band.** Max L/D falls inside the reference band for every plane except Horizon, which is 1% below it (6% in v4.1).
- **Neutral balance is real.** Both models put most planes in balance at about zero lift. A flat folded sheet's centre of gravity sits almost on its aerodynamic centre, so these planes glide only through shaping (reflex, camber) and flex. In v4.2 reflex works like a real elevator: the lattice spreads a curled trailing edge's effect over the whole wing, not just the curled strip.

## Changes in v4.2

1. **Per-design lift distribution.** Even loading, the leading-edge `fore` bias and the global `AERO.shift` are gone from wing patches; `AERO` is now gain 1 (measured flat-plate slopes match ideal theory at these Reynolds numbers) and shift 0. Keels and winglets keep the strip model.
2. **Flex stays local.** The paper's flex plunge velocity loads only its own patch (as aerodynamic damping) and stays out of the lattice. Coupling it through the lattice made the flex modes stiff: the 1 ms step drifted 7% from a converged trajectory. It now drifts 1.1%.
3. **Launch from the zero-lift line.** Each track's launch angle of attack is measured from the wing's zero-lift line, as a thrower lines a plane up by its wings, not by its keel fold. Wings sit 4–11° nose-down from the keel, so v4.1 launched planes with less real angle of attack than intended.
4. **Speed and trim.** Most planes now trim at CL 0–0.25, which means 3–5 m/s for their wing loading. Thrown at 10–12 m/s they zoom up and stall, unless the design trims nose-down. In v4.1, designs that should have looped flew flat. Reference planes tuned on v4.1 lose distance, and the anchors were recalibrated.

## Sources

- **VLM:** AeroSandbox 4.2.10 (Sharpe, MIT). Checked on an aspect-ratio-2 flat delta: lift slope 2.21–2.25 per radian, which matches lifting-surface theory.
- **Ananda, Sukumar & Selig (2015):** "Measured aerodynamic characteristics of wings at low Reynolds numbers", Aerospace Science and Technology 42:392–406. Flat plates of aspect ratio 2–5, Re 60k–150k.
  - Lift slope follows 2πA/(A+2) at A = 2–3, Helmbold at A = 4–5, and slender-wing theory at A = 2.
  - Aerodynamic centre at 0.20–0.27 of the mean chord at low angles, moving aft toward 0.5 near stall.
- **Traub (2023):** "Examination and Prediction of the Lift Components of Low Aspect Ratio Rectangular Flat Plate Wings", Aerospace 10(7):597. Provides the Polhamus/Purvis lift model and CD − CDmin = CL·tanα for sharp-edged plates.
- **Not reached:** Torres & Mueller (2004) and the Mueller & Torres DTIC report, which hold tabulated data for aspect ratios 0.5–2. They were paywalled or blocked (HTTP 403).
