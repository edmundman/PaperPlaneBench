# PaperPlaneBench

A lightweight, barebones **LLM spatial & aerodynamic reasoning benchmark** backed by an exact 3D sequential A4 origami engine and a realistic flexible-paper flight simulator (wing bending, buckling, Blasius skin friction, camber/reflex hand-shaping, ground effect, and crosswinds).

## 7 Benchmark Tracks
- **Core Tracks (3):**
  1. `cruiser` — Everyday Cruiser (`80 gsm`, 10–12 m/s, 10–14°)
  2. `wr_distance` — World-Record Distance (`100 gsm`, 28–34 m/s, 34–42°)
  3. `hang_time` — Hang-Time Glider (`80 gsm`, 14–16 m/s, 68–76°)
- **Anti-Memorization Challenge Tracks (4):**
  4. `ceiling_cap` — Indoor Ceiling Cap (`≤ 2.8 m` ceiling ends flight early)
  5. `crosswind` — Heavy `2.5 m/s` Crosswind Corridor (lateral drift penalty)
  6. `tail_payload` — `+0.5 g` Tail Paperclip Payload (`+80 mm` aft, forces CG redesign)
  7. `humid_thin` — Floppy `60 gsm` Thin Paper at `85% RH` (punishes wing buckling)

## Quickstart

```bash
npm install
npm test          # Verify origami validator, 7-track physics judge & SVG exporters
npm run bench     # Score baselines + bench/submissions/*.json -> bench/results.json
npm run build     # Build standalone 3D race viewer -> dist/race.html (~625 KB)
```

## 1. Evaluate LLMs (Zero-Shot, Iterative, Specialist, or Multimodal Vision)
```bash
# Generalist 5-turn iterative loop with 3-view visual feedback PNGs (--vision):
OPENAI_API_KEY=... node bench/runner.js --provider openai --model gpt-4o --turns 5 --vision

# Specialist mode (1 dedicated plane per track across all 7 tracks):
ANTHROPIC_API_KEY=... node bench/runner.js --provider anthropic --model claude-3-7-sonnet-latest --turns 5 --mode specialist --tracks all

# Google Gemini (or any OpenAI-compatible API via --base-url):
GEMINI_API_KEY=... node bench/runner.js --provider gemini --model gemini-2.5-pro --turns 5 --vision
```

`bench/results.json` records per-track scores, **static margin & L/D telemetry**, **failure taxonomy** (`NO_KEEL`, `SEAM_GAP`, `BUCKLED`, `STALLED`, `CEILING_HIT`, etc.), **turn-by-turn sample efficiency**, and a deterministic **`simHash`**.

## 2. Sim-to-Real Validation (Print & Throw the Winning LLM Plane!)
```bash
node bench/cli-svg.js bench/submissions/sample-swept-needle.json
```
Or click **A4 SVG** in the 3D viewer (`dist/race.html`) to download a 1:1 printable crease pattern with a 50 mm scale bar.

## 3. Watch the 3D Race & Record a Comparison Video (MP4)
```bash
npm run build
# Open dist/race.html in any browser to watch all 7 tracks in 3D

# Record a 1440x900 30fps comparison MP4 (requires Chromium + ffmpeg):
npm run record-video
node bench/record-race.mjs --track ceiling_cap --out bench/ceiling-race.mp4
```
