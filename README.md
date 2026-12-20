# PaperPlaneBench

PaperPlaneBench evaluates how language models design folded A4 planes under simulation feedback. A submission specifies sequential folds and shaping. A geometry validator checks the design before a flexible-paper simulator evaluates its flights.

**Version 4 is a new scoring protocol.** No v4 model results have been published. The [archived leaderboard](bench/results.json), website, videos, paper figures and LaTeX table describe earlier experiments. See the [historical audit](paper/REVIEW.md) for limitations. The simulator has not been validated against measured flights.

## Reproduce a local evaluation

Use Node 24.8.0 and the dependency lockfile. The following commands require no provider credentials. Choose an empty output directory for a new experiment.

```sh
npm ci
npm test
npm run build
npm run probes
node bench/runner.js --dir bench/submissions --references --out runs/local
npm run replay -- runs/local/*.json
```

Replay recomputes scores from stored designs, checks per-launch values and rejects incompatible manifests. See the [v4 protocol](paper/PROTOCOL.md) for selection, failure handling, statistics and limitations. Use `npm run judge -- bench/submissions/sample-swept-needle.json --track cruiser` for one design.

## Tasks and tracks

A **generalist** submits one design for the selected tracks. A **specialist** starts an independent session for each track. Report them separately. The scores below use fixed lower and upper anchors in the metric's units. Each anchor corresponds to 20 or 100 points respectively.

| Track | Conditions | Primary metric | Anchors |
|---|---|---|---|
| cruiser | 80 gsm, 10–12 m/s | distance (m) | 13.2, 21.4 |
| wr_distance | 100 gsm, 28–34 m/s | distance (m) | 18, 84 |
| hang_time | 80 gsm, 68–76° | time aloft (s) | 2.5, 7.6 |
| ceiling_cap | contact at 2.8 m ends flight | distance (m) | 10.5, 18.5 |
| crosswind | ±2.5 m/s | distance less 1.5 times absolute drift, floored at zero (m) | 9, 17.5 |
| tail_payload | 0.5 g point mass 80 mm aft of sheet centre | distance (m) | 8.5, 17.5 |
| humid_thin | 60 gsm, 85% relative humidity | distance (m) | 11, 21 |

## Model experiments

These commands make paid API requests. Set `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` for the chosen provider. Set `MODEL` to a model identifier and `N` to the planned number of replicate blocks. Vision uses the lockfile's Playwright Chromium.

```sh
npx playwright install chromium --only-shell
node bench/run-paper-matrix.mjs --provider openai --model "$MODEL" --repeats "$N" --out runs/study
npm run replay -- runs/study/*.json
node bench/summarize.mjs runs/study/*.json
```

The generalist matrix runs one zero-shot session and three five-proposal sessions per block. A failed session is saved as incomplete and the matrix continues. To retry it, rerun with `--group <id>` and the same `--out`; complete sessions are skipped. `--feedback raw` removes design advice from feedback and `--no-example` removes the example design from the prompt. For a separate specialist study use `node bench/runner.js --mode specialist --tracks core --agentic --max-tools 10 --provider openai --model "$MODEL" --repeats "$N" --out runs/specialists`. The [Inspect adapter](inspect_eval/README.md) has its own message and submission policy.

Non-model baselines use the same budget, development evaluator and selection rule. They need no credentials:

```sh
node bench/runner.js --search random --turns 5 --repeats "$N" --tracks all --out runs/study
node bench/runner.js --search local --turns 5 --repeats "$N" --tracks all --out runs/study
```

## Design tools

- [Prompt and design schema](bench/prompt.md)
- `npm run export-svg -- bench/submissions/sample-swept-needle.json` produces a printable A4 guide.
- `npm run build` generates `dist/race.html`. Its stored scores are historical. Interactive flights use the current simulator.
- `npm run figures` regenerates legacy figures from the archive only.
