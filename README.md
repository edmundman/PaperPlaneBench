# PaperPlaneBench

A lightweight, physics-grounded **LLM spatial reasoning & aeroelastic design benchmark** backed by an exact 3D sequential A4 origami engine and a realistic flexible-paper flight simulator (wing bending, buckling, Blasius skin friction, camber/reflex hand-shaping, ground effect, and crosswinds).

Unlike static geometry or discrete block-building benchmarks, **PaperPlaneBench** couples strict single-sheet origami topology to 6-DOF flexible-body flight dynamics — and lets you export any model's plane as a 1:1 printable A4 sheet to throw in real life.

## First Frontier Shootout Results (7 Tracks · 5 Turns + 3-View Vision · `simHash = ae85d0393218`)

| Rank | Model | Plane | Score | Cruiser | WR Dist | Hang | Ceiling | Crosswind | Tail Payload | Humid 60g |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| *Ref* | *RL Baseline* | *Apex-100 (RL WR)* | **70.2** | 15.1m | 83.9m | 3.10s | 17.4m | 6.8m | 17.5m | 26.0m |
| *Ref* | *RL Baseline* | *Horizon (RL Cruiser)* | **58.0** | 20.0m | 14.1m | 2.83s | 21.1m | 8.5m | 22.4m | 10.9m |
| **1** | **`gemini-4-hydrogen`** | **Apex-Delta All-Rounder** | **32.8** | **13.8m** | 9.9m | 2.67s | **15.5m** | 4.0m | **14.4m** | 10.9m |
| *Ref* | *Human Baseline* | *Classic Dart* | **29.1** | 13.2m | 17.3m | 2.48s | 13.8m | 1.9m | 13.9m | 10.2m |
| **2** | **`gemini-3.8-flash`** | **AeroApex Record Dart** | **23.5** | 12.6m | 15.3m | 2.63s | 11.9m | 1.2m | 12.1m | 9.2m |
| **3** | **`claude-opus-5-5`** | **Triple-Layer Narrow Dart Mk2** | **21.6** | 8.6m | **26.0m** | 2.71s | 8.6m | **4.0m** | 9.7m | **12.3m** |
| *Ref* | *RL Baseline* | *Cloud-9 (RL Hang-Time)* | **20.1** | 4.4m | 4.5m | 7.48s | 5.7m | 0.0m | 5.8m | 3.7m |
| **4** | **`gpt-6.3-astra`** | **Kestrel X7 — Box-Spar** | **19.3** | 7.5m | 8.6m | **5.60s** | 7.2m | 1.2m | 7.7m | 6.1m |
| **5** | **`gpt-6.2-sol`** | **Tucked Tapered-Hem Cruiser** | **17.6** | 6.5m | 4.9m | 5.22s | 6.6m | 1.0m | 7.6m | 7.0m |
| **6** | **`claude-sonnet-5-5`** | **Stiff Dart Delta** | **17.2** | 5.8m | 7.2m | 5.33s | 6.2m | 0.2m | 6.0m | 6.9m |

Watch the 10-plane head-to-head 3D race clip at [`bench/frontier-shootout.mp4`](bench/frontier-shootout.mp4), or build `dist/race.html` (`npm run build`) to open the interactive **Leaderboard & 3D Plane Inspector**.

## 7 Benchmark Tracks

| Group | Track ID | Conditions | Scoring Metric |
|---|---|---|---|
| **Core** | `cruiser` | 80 gsm A4 · 10–12 m/s · 10–14° | Mean distance (m) |
| **Core** | `wr_distance` | 100 gsm A4 · 28–34 m/s · 34–42° | Mean distance (m) |
| **Core** | `hang_time` | 80 gsm A4 · 14–16 m/s · 68–76° | Mean time aloft (s) |
| **Challenge** | `ceiling_cap` | Indoor ceiling at `2.8 m` (contact ends flight) | Mean distance (m) |
| **Challenge** | `crosswind` | Heavy `2.5 m/s` crosswind corridor | `max(0, x - 1.5·|y|)` |
| **Challenge** | `tail_payload` | `+0.5 g` paperclip at `+80 mm` aft (CG shift) | Mean distance (m) |
| **Challenge** | `humid_thin` | Floppy `60 gsm` (`76 µm`) paper at `85% RH` | Mean distance (m) |

## Quickstart

```bash
npm install
npm test          # Verify origami validator, 7-track physics judge & SVG exporters
npm run bench     # Score baselines + bench/submissions/*.json -> bench/results.json
npm run build     # Build standalone 3D race viewer -> dist/race.html (~640 KB)
```

## 1. Evaluate Frontier Models (Zero-Shot, Iterative, Specialist, or Multimodal Vision)

```bash
# OpenAI (GPT-6 series — or any OpenAI-compatible endpoint via --base-url)
OPENAI_API_KEY=... node bench/runner.js --provider openai --model gpt-6.3-astra --turns 5 --vision
OPENAI_API_KEY=... node bench/runner.js --provider openai --model gpt-6.2-sol --turns 5 --mode specialist --tracks all

# Anthropic (Claude 5 series)
ANTHROPIC_API_KEY=... node bench/runner.js --provider anthropic --model claude-opus-5-5 --turns 5 --vision
ANTHROPIC_API_KEY=... node bench/runner.js --provider anthropic --model claude-sonnet-5-5 --turns 5 --mode specialist --tracks all

# Google Gemini (Gemini 4 series)
GEMINI_API_KEY=... node bench/runner.js --provider gemini --model gemini-4-carbon --turns 5 --vision
GEMINI_API_KEY=... node bench/runner.js --provider gemini --model gemini-4-neon --turns 5 --mode specialist --tracks all
```

**Zero-API Folder Mode:** Paste JSON outputs from any chat UI into `bench/submissions/<model>.json` and run `npm run bench`.

### Metrics & Reproducibility
Every run in `bench/results.json` records:
- Per-track normalized scores (`0–100`, calibrated against `Classic Dart = 20` and GPU-evolved RL champions `= 100`)
- Aerodynamic telemetry: **static margin (mm)**, **glide ratio ($L/D$)**, **lateral drift**, **ceiling hits**, and **max wing-tip flex**
- Structured **failure taxonomy** (`JSON_NOT_FOUND`, `NO_KEEL`, `CREASE_MISSES_SHEET`, `SEAM_GAP`, `TOO_MANY_LAYERS`, `BUCKLED`, `STALLED`, `NOSEDIVE`, `CEILING_HIT`, `HIGH_DRIFT`)
- Turn-by-turn **sample-efficiency history** (`Turn 1 → Turn N`) and **`validRate`**
- Deterministic simulator **SHA-256 `simHash`**

## 2. Sim-to-Real Validation (Print & Throw the Winning Plane)

```bash
node bench/cli-svg.js bench/submissions/sample-swept-needle.json
```
Or click **A4 SVG** in the 3D viewer (`dist/race.html`) to download a 1:1 printable A4 crease pattern with a 50 mm scale check.

## 3. 3D Race Viewer & Comparison Video (MP4)

```bash
npm run build
# Open dist/race.html in any browser to watch all 7 tracks in 3D

# Record a 1440x900 30fps comparison MP4 (requires Chromium + ffmpeg):
npm run record-video
node bench/record-race.mjs --track wr_distance --out bench/wr-race.mp4
node bench/record-race.mjs --track ceiling_cap --out bench/ceiling-race.mp4
```
