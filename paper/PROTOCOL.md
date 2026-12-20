# PaperPlaneBench v4 experimental protocol

## Primary question

Under an equal budget of five proposals, does feedback improve the selected design's score on launch conditions excluded from feedback? Use text versus independent proposals as the primary comparison and vision versus text as a secondary comparison. Report zero-shot separately. Specify the model snapshots, study size, stopping rule, planned contrasts, retry policy and track set before collection. Choose the number of independent sessions from a pilot and a meaningful effect size.

## Selection and budgets

- Generalists share one design across all requested tracks. Specialist sessions each target a single track. The first three tracks in the README are the core set. Track order determines which track is imaged.
- The matrix rotates the order of four conditions by one position per replicate. Zero-shot requests one proposal. Independent sampling requests five with a fresh chat context each time. Text and vision use five turns with the same development feedback. Vision also supplies a PNG of the first requested track after each valid nonfinal turn. No image is available for invalid designs.
- Select the highest development composite. Prefer valid over invalid at a tie, then the earliest proposal. Only this selection receives final scoring. The saved history retains the first and last attempts. Compare search success separately from whether the model improved on its own first proposal.
- Agentic experiments are separate. At most K model steps and K executed tools are allowed per session. Every inspection, simulation and submission counts, including parallel calls in response order. Stop at the first submission or exhausted budget. A raw JSON answer can end a session. If no answer is submitted, use the highest valid development simulation. Explicit invalid submissions receive zero. No second chance follows final scoring.
- Invalid model answers receive zero. An API, renderer or unexpected solver error stops collection with an incomplete record. Count these separately. A failed session has no recoverable partial trace. Do not silently drop failures or rerun only poor scores.

## Flight design

The published [judge](../bench/judge.js) contains the full launch grid, material and aerodynamic parameters. Conditions are public and excluded from the runner's feedback, so this is a protocol split with no protection against prior knowledge of the grid.

Development uses the nominal sheet at the mean grid speed, midpoint angle and both signs of the maximum wind magnitude. Final scoring uses the original endpoint angles and every listed launch for each of three copies. This gives 36 trials per core track and 24 per challenge track, or 204 flights per valid seven-track design. Each launch starts with a fresh sheet at a 1 ms integration step. Gravity acts along positive world Z. Altitude is negative Z. Contact uses the outer sheet surface, interpolated between adjacent states. Peak altitude refers to the centre of mass.

The nominal copy uses the submitted folds. Two additional copies use seeds 4201 and 9107. The seeded generator perturbs crease offsets and keel height by up to 0.5 mm and nonflat angles by up to 1.25°. Fully flat folds stay flat. The parametric Classic Dart reference perturbs keel height and dihedral only. The initial fold audit uses the thickest requested stock. Perturbations test manufacturing tolerance after that audit. Recognized geometry build failures give zero primary performance for every launch of that copy and are logged. Peak and drift diagnostics use successful flights.

The tail load is a rigid point mass at (−0.08, 0, 0) m in forward/right/down coordinates relative to the A4 centre. It affects mass, CG, body inertia and aerodynamic moment arms. The simulator omits clip drag and local structural deformation by the clip. The area-centroid offset and range-to-peak ratio are geometric summaries. High deformation, short flights and possible stalls are heuristic flags. They do not directly penalize score.

## Scoring and analysis

For each track take the mean of the raw trial metric before normalization. Clamp negative downrange distances to zero. For crosswind apply the drift penalty per throw. For anchors A and B from the README, assign 20x/A below A and 20 + 80(x − A)/(B − A) above it, clipped to [0,100]. Round track scores to one decimal, then take the unweighted mean and round to one decimal. Anchors are fixed historical constants. They do not imply that any current reference earns a particular score.

Run replay before analysis. The summary tool separates task, group, provider, model, ordered tracks, endpoint and budget. It reports all-attempt means, final validity counts, valid-only means, incomplete counts and paired differences on complete blocks. Percentile intervals use 10,000 bootstrap resamples of sessions or paired block differences, seed 20261220. With one observation the interval is omitted. Small samples can give misleadingly narrow intervals. Report the number of pairs, including missing blocks, and inspect model identifiers returned by providers for snapshot changes. The unit of replication is the session, never individual simulated flights.

## Reproduction boundary

Use the same Git tree, Node version, platform and architecture for exact replay. Each JSON file records hashes of the simulation and runner inputs, runtime, Git HEAD when available, prompt, tracks, seeds, configuration, raw design or provider answers, and per-launch metrics. Git HEAD alone excludes uncommitted edits. Preserve a clean source snapshot with the files. Store the ignored runs directory separately before moving machines. Files can contain model outputs and images. Review before sharing.

Replay checks protocol identity and recomputes flight results offline. It does not authenticate provider identity, recreate stochastic generations or guarantee floating-point identity on other platforms. The archive uses an incompatible protocol. Do not mix v4 files with the old leaderboard. The archived paper review and its replay script describe revision b8edce4 only.
