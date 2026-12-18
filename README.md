# PaperPlaneBench

A lightweight, physics-grounded **LLM spatial reasoning & aeroelastic design benchmark** backed by an exact 3D sequential A4 origami engine and a realistic flexible-paper flight simulator (wing bending, buckling, Blasius skin friction, camber/reflex hand-shaping, ground effect, and crosswinds).

Unlike static geometry or discrete block-building benchmarks, **PaperPlaneBench** couples strict single-sheet origami topology to 6-DOF flexible-body flight dynamics — and lets you export any model's plane as a 1:1 printable A4 sheet to throw in real life.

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
