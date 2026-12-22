# Launcher tasks

The benchmark's machine launcher ([`hardware/`](../hardware/SHOPPING_LIST_AND_BUILD_GUIDE.md)), simulated. A model gets 6 test volleys of 3 shots, sees the measured results, then commits to final settings scored on 16 new shots. The metric is mean horizontal distance. These tasks are separate from the v4 tracks and don't affect their scores.

| Task | The model chooses | 20 points | 100 points |
|---|---|---|---|
| `dart` | launch angle and power for a fixed Classic Dart | 12.7 m (12°, about 11 m/s) | 16.9 m (best setting found) |
| `design` | the plane, launch angle and power | 16.9 m (the best-tuned dart) | 55.4 m (1.1 × the best known plane) |

```sh
node bench/launcher-eval.mjs --task dart --search climb --repeats 5 --out runs/launcher     # or --search random; no model calls
node bench/launcher-eval.mjs --task dart --provider openai --model "$MODEL" --repeats 5 --out runs/launcher   # paid API calls
node bench/launcher-eval.mjs --replay runs/launcher/<file>.json
node bench/launcher-calibrate.mjs    # after any simulator or launcher change
```

**Why the dart task is a useful test:** distance climbs with power up to about 33%, then falls off a cliff. Above about 17 m/s the paper bends, the dart pitches up and loops. Shot-to-shot scatter means the best setting is just short of the edge. Power matters much more than angle: any angle from 6° to 18° is within 0.5 m of the best. Over 16 seeds, random search averages 45 points and hill climbing 44.

## What is simulated

PWM voltage and the motor's torque curve set the wheel speed. The wheels slow as they drive the plane, and foam traction acts only where the keel is 5–17 mm deep. The plane leaves with its wings flat to the deck and flies in the v4.2 simulator (80 gsm). Dial, angle, seating, bank and air vary from shot to shot.

Motor voltage, no-load speed and wheel size come from the parts. **Stall current, wheel inertia, foam pinch force, friction, slip and the scatter are assumed** (see `RIG` in [`launcher.js`](launcher.js)). So the shape of the problem is meaningful, but the dial percentages are predictions. Not modelled: power-supply current limits, keel crushing, and folding errors.

## Matching the real launcher

Predicted dial settings for a Classic Dart with 12 V, 22,000 RPM RS-550 motors:

| Exit speed | Dial | Wheel speed |
|---|---|---|
| 11 m/s | 24% | 4,800 RPM |
| 12 m/s | 26% | 5,300 RPM |
| 15 m/s | 32% | 6,500 RPM |
| 25 m/s | 52% | 10,800 RPM |

1. Film the exit at 240 fps at 20, 30, 40 and 50% power, 5 shots each. Fit `slip` to the slower shots, and `pinchN` to the speed where more power stops helping. The spread gives `sigma.power`.
2. Rerun `launcher-calibrate.mjs`.
3. Fly the dart at 12° and 20, 25, 30, 33, 36 and 40% power. If the real distance also peaks and then drops, the simulator's flex behaviour is confirmed. If it keeps climbing, the paper stiffness needs correcting.
