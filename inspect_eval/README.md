# UK AISI `inspect_ai` Integration for PaperPlaneBench

This adapter uses the v4 judge but has a separate message budget and final-answer policy. Report it separately from the Node matrix.
Run **PaperPlaneBench** directly inside [Inspect AI](https://github.com/UKGovernmentBEIS/inspect_ai) using the exact same deterministic Node origami validator and realistic flexible-paper flight simulator (`bench/inspect-bridge.mjs`).

## Install
```bash
pip install inspect-ai
npm ci
```

## Run Evaluations
```bash
# Zero-Shot (Core 3 Tracks)
inspect eval inspect_eval/paperplanebench.py@paperplanebench_zeroshot --model openai/gpt-6.3-astra

# Agentic Specialist (with live `inspect_geometry` & `simulate_plane` tools)
inspect eval inspect_eval/paperplanebench.py@paperplanebench_agentic --model anthropic/claude-opus-5-5

# All 7 Tracks (Core + 4 Anti-Memorization Challenges)
inspect eval inspect_eval/paperplanebench.py@paperplanebench_agentic -T tracks=all --model google/gemini-4-hydrogen

# View interactive Inspect logs
inspect view
```
