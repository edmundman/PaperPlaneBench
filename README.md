# PaperPlaneBench

A lightweight, physics-grounded **LLM spatial reasoning & aeroelastic design benchmark** backed by an exact 3D sequential A4 origami engine and a realistic flexible-paper flight simulator (wing bending, buckling, Blasius skin friction, camber/reflex hand-shaping, ground effect, and crosswinds).

Unlike static geometry or discrete block-building benchmarks, **PaperPlaneBench** couples strict single-sheet origami topology to 6-DOF flexible-body flight dynamics — and lets you export any model's plane as a 1:1 printable A4 sheet to throw in real life.

## Multi-Mode Frontier Shootout Results (`simHash = 461f15579dc8`)

Comparing **Zero-Shot** (1 turn), **Iterative + Vision** (5 turns, generalist across 7 tracks), and **Agentic Specialist** (10 tool calls/track with `inspect_geometry` + `simulate_plane` across the 3 core tracks):

| Rank | Model | Mode | Best Plane | Score | Cruiser | WR Dist | Hang-Time | Time / Tokens |
|---|---|---|---|---:|---:|---:|---:|---:|
| *Ref* | *RL Baseline* | *baseline* | *Apex-100 (RL Distance)* | **70.2** | 15.1m | 83.9m | 3.10s | — |
| *Ref* | *RL Baseline* | *baseline* | *Horizon (RL Cruiser)* | **58.0** | 20.0m | 14.1m | 2.83s | — |
| **1** | **`gpt-6.3-astra`** | **`agentic-specialist`** | **Bolt 6** | **46.5** | 9.3m | **64.4m** | 4.37s | 114s · 85k |
| **2** | **`claude-opus-5-5`** | **`agentic-specialist`** | **Triple-Tuck Landscape Floater** | **36.3** | 11.0m | 12.1m | **6.24s** | 104s · 116k |
| **3** | **`gemini-4-hydrogen`** | **`iterative-5+vision`** | **Apex-Delta All-Rounder** | **32.8** | **13.8m** | 9.9m | 2.67s | 585s · 177k |
| *Ref* | *Human Baseline* | *baseline* | *Classic Dart* | **29.1** | 13.2m | 17.3m | 2.48s | — |
| **4** | **`gemini-4-hydrogen`** | **`agentic-specialist`** | **NoseTuck Tuned v5a** | **28.3** | 5.4m | 15.2m | 5.03s | 108s · 115k |
| **5** | **`gemini-3.8-flash`** | **`iterative-5+vision`** | **AeroApex Record Dart** | **23.5** | 12.6m | 15.3m | 2.63s | 471s · 94k |
| **6** | **`claude-opus-5-5`** | **`iterative-5+vision`** | **Triple-Layer Narrow Dart Mk2** | **21.6** | 8.6m | 26.0m | 2.71s | — |
| **7** | **`gpt-6.3-astra`** | **`zero-shot`** | **A4 Endurance Dart** | **26.3** | 13.0m | 15.8m | 2.50s | 22s · 3k |
| *Ref* | *RL Baseline* | *baseline* | *Cloud-9 (RL Hang-Time)* | **20.1** | 4.4m | 4.5m | 7.48s | — |
| **8** | **`gpt-6.3-astra`** | **`iterative-5+vision`** | **Kestrel X7 — Box-Spar** | **19.3** | 7.5m | 8.6m | 5.60s | — |
| **9** | **`gpt-6.2-sol`** | **`iterative-5+vision`** | **Tucked Tapered-Hem Cruiser** | **17.6** | 6.5m | 4.9m | 5.22s | — |
| **10** | **`claude-sonnet-5-5`** | **`iterative-5+vision`** | **Stiff Dart Delta** | **17.2** | 5.8m | 7.2m | 5.33s | — |
| *DQ* | **`claude-opus-5-5`** | **`zero-shot`** | *FAIL: `UNFOLDABLE_FLAP` (flap too narrow for stack)* | **0.0** | — | — | — | 10s · 3k |
| *DQ* | **`claude-sonnet-5-5`** | **`zero-shot`** | *FAIL: `TOO_MANY_LAYERS` (>10 ply stack)* | **0.0** | — | — | — | 5s · 3k |
| *DQ* | **`gemini-4-hydrogen`** | **`zero-shot`** | *FAIL: `TOO_MANY_LAYERS` (>10 ply stack)* | **0.0** | — | — | — | 7s · 3k |
| *DQ* | **`gemini-3.8-flash`** | **`zero-shot`** | *FAIL: `TOO_MANY_LAYERS` (>10 ply stack)* | **0.0** | — | — | — | 4s · 2k |
| *DQ* | **`gpt-6.2-sol`** | **`zero-shot`** | *FAIL: `EMPTY_FOLDS` (invalid fold array)* | **0.0** | — | — | — | 70s · 9k |

Watch the 3D race clips at [`bench/wr-shootout.mp4`](bench/wr-shootout.mp4) (`Bolt 6` vs `Apex-100`), [`bench/ceiling-shootout.mp4`](bench/ceiling-shootout.mp4) (2.8m indoor ceiling collision), and [`bench/frontier-shootout.mp4`](bench/frontier-shootout.mp4), or build `dist/race.html` (`npm run build`) to open the interactive **Multi-Mode Leaderboard & 3D Plane Inspector**.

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

## 3. UK AISI `inspect_ai` Compatibility

Run **PaperPlaneBench** directly inside [Inspect AI](https://github.com/UKGovernmentBEIS/inspect_ai) via [`inspect_eval/paperplanebench.py`](inspect_eval/paperplanebench.py):

```bash
pip install inspect-ai
inspect eval inspect_eval/paperplanebench.py@paperplanebench_agentic --model openai/gpt-6.3-astra
inspect eval inspect_eval/paperplanebench.py@paperplanebench_zeroshot --model anthropic/claude-opus-5-5
inspect view
```

## 4. Paper Figures & LaTeX Tables

Generate all 4 publication-ready vector figures (`paper/figures/fig1_modes.svg` .. `fig4_gallery.svg`) and `paper/tables.tex` directly from `bench/results.json`:

```bash
npm run figures
```

## 5. 3D Race Viewer & Comparison Video (MP4)

```bash
npm run build
# Open dist/race.html in any browser to watch all 7 tracks in 3D

# Record a 1440x900 30fps comparison MP4 (requires Chromium + ffmpeg):
npm run record-video
node bench/record-race.mjs --track wr_distance --out bench/wr-race.mp4
node bench/record-race.mjs --track ceiling_cap --out bench/ceiling-race.mp4
```
