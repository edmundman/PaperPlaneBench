# PaperPlaneBench research review

> Historical audit of the original checkout. For current behavior see the [v4 protocol](PROTOCOL.md). The diagnostic values below describe the older code.

Reviewed revision `b8edce4` on macOS arm64 with Node 24.8.0. The repository contains a simulator, evaluation harness, public demo, figures and a LaTeX table. It has the ingredients for a benchmark paper. Treat the current leaderboard as exploratory.

## Research question

**Does simulator feedback help a model produce a valid folded design that performs well under unseen launch and fabrication conditions, given a fixed number of proposals?**

This is a claim about feedback-driven design. A score also depends on schema adherence, prior knowledge of paper planes, the example design, and search. Isolating spatial reasoning would require separate tasks, such as predicting the next folded outline or identifying an infeasible crease without access to the simulator.

The most interesting result in the archive is easy to miss. The highest seven-track vision run scored **32.8 on turn one**, before it received an image. Its final attempt scored **25.6**. Across the six vision runs, two peaked on turn one and only one peaked on turn five. Best-of-five measures the best design found with a selection rule. It cannot by itself show that models learned from visual feedback.

## Fix before collecting more runs

| Priority | Finding and evidence | Acceptance test |
|---|---|---|
| 1 | `bench/judge.js` creates one sheet per copy and reuses it across throws. `sim/paper.js` updates flex, velocity, material memory and pressure. Reversing launch pairs while keeping both wind signs and the same perturbed subsets changed Apex-100 from **83.88 to 85.40 m** on WR distance. | Build fresh dynamic state for each independent launch. Assert per-condition results agree after permuting order. If studying repeated wear, specify it as a separate sequential task. |
| 2 | `applyPayload` shifts body patches after `paper()` has built the arrays used by `flow()`. The mass changes, but aerodynamic moments still use the old patch positions. Moving Apex-100's 0.5 g payload from −80 to +80 mm changed the reported margin from **28.1 to 42.7 mm** while both quick runs gave **17.46 m**. | Specify the coordinate origin. Recompute CG, inertia and force moment arms before building the flexible model. Verify a known point mass analytically and test that opposite offsets change pitch response. |
| 3 | Quick mode takes even throw indices. So do both perturbed copies in full mode. On crosswind, full evaluation therefore has **12 negative versus 4 positive** winds. A failed perturbed build silently falls back to the unperturbed geometry. | Cross each copy with paired winds, report failed builds, and use distinct development and final conditions. Check counts by sign and seed. |
| 4 | The prompt asks for a minimum 5 mm flap. `sim/stack.js` uses at least 6 mm for ordinary folds. `bench/schema.js` audits at 102 μm even when the track uses 76 or 120 μm. | Generate instructions from the validator. Test borderline designs and specify whether fabrication validity is per stock or universal. |
| 5 | The judge caps scores at **120**, the README promises 100, and Classic Dart's saved seven-track mean is **29.1**. The reported L/D is distance divided by peak height with a floor. Static margin uses an area centroid. Stall and buckling labels use thresholds. | Publish the piecewise formula and fixed anchors, give raw units first, and label these quantities as proxies. Test thresholds, clipping and missing tracks. |

## Rebuild the evaluation protocol

1. **Separate tasks.** One generalist plane across seven tracks and three independent specialist designs are distinct submissions. The 46.5 specialist result combines Dart R, Bolt 6 and Arrow. Bolt 6 alone earned the 64.41 m distance result. Show the correct design per track in the viewer and downloads. Compare specialists with specialists. Keep Classic Dart as a named reference design. Document how the optimized designs were obtained, including search budget and training conditions, before claiming a human or RL comparison.
2. **Control the budget.** Compare five independent proposals without feedback, five with text feedback and five with the same text plus images. Give each arm the same prompt example, development evaluator and selection rule. Save first, final and best development designs. Score a locked selection once on unseen cases. Include an unchanged prompt example (currently **15.9** on seven tracks), simple random search and local parameter search with equal simulator calls. Add a no-example arm to measure copying.
3. **Separate feedback from evaluation.** Iterative runs currently return full judge scores and retain the maximum. Agentic runs use a subset, then full scoring with fallback. The agent loop counts model steps while allowing multiple calls per step. Recorded specialist totals range from **30 to 36** for a nominal 30 calls. Enforce a shared counter, document fallback, and align the Inspect adapter's final-answer and message limits or label its results separately.
4. **Quantify uncertainty.** Pilot repeated independent sessions for each model and condition. Use pilot variance and a prespecified smallest meaningful difference to choose the final sample size. Pair conditions on the same test scenarios. Report all-attempt scores with invalid answers scored zero, validity rates, valid-only performance and paired differences with 95% intervals over independent sessions. Keep simulation variability separate. Fixed throws of one plane are not independent model runs. Report API failures separately and predefine retry rules.
5. **Freeze a release.** Archive raw replies, per-turn designs, images, tool traces, model snapshot, sampling settings, runtime, dependency lock, prompt, simulator, track definitions, seeds and costs per run. Keep historical results immutable. The runner can merge old entries under a new global hash. Generate README, website and tables from one manifest. Mark missing runs explicitly. Figure 1 currently draws missing text runs as zeros. Only three of six models have text runs. Add replay and physics tests to CI before deploying Pages. Add a license and citation metadata after confirming ownership.

## What would support a real-world claim?

Start with a blinded pilot of several designs spanning predicted performance and geometry. Have multiple builders fold independent copies. Measure mass, CG, dimensions and fold failures. Randomize launch order, record release speed, angle, height and wind, and track landing distance and flight time. Compare predictions at measured release conditions with observed errors and rank agreement. Reserve designs for validation before calibrating coefficients. Report failures as well as successes. Printable guides alone establish export capability.

For a physical comparison, [Centre of mass location, flight modes, stability and dynamic modelling of gliders](https://doi.org/10.1017/jfm.2022.89) examines how mass placement affects gliding modes in stiffened sheets. The experimental setup offers a controlled check for the payload model. Flexible folded A4 designs still need their own measurements. The [NeurIPS paper checklist](https://neurips.cc/public/guides/PaperChecklist) is a useful guide for reporting sources of variation, compute and reproducibility.

## Reproduce this review

Run from the repository root. No model keys or paid calls are needed.

```sh
npm test
node paper/probes.mjs
node paper/replay.mjs
```

The four existing tests passed. The probes print the order, payload and prompt-example checks. Replay uses the saved compiled design for each valid track, including each specialist's own plane. It compares the rounded primary metric and normalized score and exits nonzero for a simulator hash or numerical mismatch. It cannot reconstruct model generation, invalid raw responses or every intermediate proposal.

The README lists `461f15579dc8`, the archive and LaTeX table list `9327aaf3d677`, and this checkout computes `532db6ef5230`. The prompt matches the archive. The only hashed source changed since the results commit `69813dc` is the renderer `sim/field.js`. The hash discrepancy alone does not explain numerical differences. Separate scoring code from presentation assets in the release manifest.

Local replay covered **116 track results across 20 valid records**. Fourteen primary measurements differed at stored precision and twelve normalized scores changed. For example, Kestrel X7 on humid thin paper changed from 6.05 to 7.05 m (11.0 to 12.8 points). Five invalid records were skipped. The source of these differences remains unresolved. Reproduce on the original runtime and compare per-throw traces before updating any published values.
