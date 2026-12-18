# PaperPlaneBench

A lightweight, barebones **LLM spatial & aerodynamic reasoning benchmark** backed by an exact 3D sequential A4 origami engine and a realistic flexible-paper flight simulator (wing bending, buckling, Blasius skin friction, camber/reflex hand-shaping, ground effect, and crosswinds).

## Layout
- `sim/` — Self-contained realistic flexible-paper flight simulator, origami folder, ply auditor, and Three.js 3D flight arena (~96 KB total).
- `bench/` — JSON schema validator, 3-track realistic physics judge, standardized LLM prompt, multi-provider API runner (Zero-Shot & N-Turn Iterative), and 3D race video recorder.
- `viewer/` — Minimal single-page 3D race visualizer (watch benchmark planes fly head-to-head + paste JSON to test live).

## Quickstart

```bash
npm install
npm test          # Verify origami validator & realistic physics judge
npm run bench     # Score baselines + bench/submissions/*.json -> bench/results.json
npm run build     # Build standalone 3D race viewer -> dist/race.html (~600 KB)
```

## 1. Judge a Single JSON Submission
```bash
node bench/cli-judge.js bench/submissions/sample-swept-needle.json
```

## 2. Evaluate LLMs (Zero-Shot or Multi-Turn Iterative Loop)
```bash
# OpenAI (or any OpenAI-compatible API via --base-url: OpenRouter, DeepSeek, Ollama)
OPENAI_API_KEY=... node bench/runner.js --provider openai --model gpt-4o --turns 5

# Anthropic
ANTHROPIC_API_KEY=... node bench/runner.js --provider anthropic --model claude-3-7-sonnet-latest --turns 5

# Google Gemini
GEMINI_API_KEY=... node bench/runner.js --provider gemini --model gemini-2.5-pro --turns 5
```

Or paste outputs manually into `bench/submissions/<model>.json` and run `npm run bench`.

## 3. Watch the 3D Race & Record a Comparison Video (MP4)
```bash
npm run build
# Open dist/race.html in any browser to watch the planes fly in 3D

# Record a 1440x900 30fps comparison MP4 (requires Chromium + ffmpeg):
npm run record-video
node bench/record-race.mjs --track wr_distance --out bench/wr-race.mp4
```
