// Summarize a finished study (bench/run-study.sh) into bench/leaderboard.json. No model calls.
// Usage: node bench/make-leaderboard.mjs runs/<study> [--partial]
// A model's score is the mean over all its five-proposal sessions with written feedback, the
// protocol's primary feedback condition. Invalid designs count as zero. Launcher tasks are separate.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ALL_TRACKS } from "./judge.js";
import { computeSimHash } from "./runner.js";

const HEADLINE = "text", CONDITIONS = ["zero-shot", "independent", "text", "vision"], METRICS = ["meanDist", "meanDur", "meanEffDist", "score"];
const COLORS = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#d97706", "#0891b2", "#db2777", "#475569", "#65a30d", "#7c2d12", "#1e3a8a", "#f472b6"];
const partial = process.argv.includes("--partial"), study = process.argv[2];
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const mean = (xs) => +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1);
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".json") ? [path.join(dir, e.name)] : []);

const simHash = computeSimHash(), models = new Map();
const get = (config) => {
  if (!models.has(config.model)) models.set(config.model, { model: config.model, provider: config.provider, sessions: {}, launcher: { dart: [], design: [] }, usage: { inputTokens: 0, outputTokens: 0, reasoningTokens: 0 } });
  return models.get(config.model);
};
const spend = (m, u) => { for (const k in m.usage) m.usage[k] += u?.[k] ?? 0; };
for (const run of walk(path.join(study, "tracks")).map(read)) {
  if (run.simHash !== simHash) throw Error("The simulator changed since this study");
  if (run.config.incomplete) continue;
  const m = get(run.config), [row] = run.entries;
  (m.sessions[run.config.condition] ??= []).push({ replicate: run.config.replicate, row });
  spend(m, row.usage);
}
for (const run of walk(path.join(study, "launcher")).map(read)) {
  if (run.simHash !== simHash) throw Error("The simulator changed since this study");
  const m = get(run);
  for (const s of run.sessions) {
    m.launcher[run.task].push({ score: s.final.score, distance: s.final.meanDistance });
    for (const h of [...s.history, s.finalMeta]) spend(m, h.usage);
  }
}

// The single best design from any session, for the printable guides. Not used for ranking.
const strongest = (m) => {
  const all = Object.entries(m.sessions).flatMap(([condition, list]) => list.filter((s) => s.row.ok).map((s) => ({ condition, row: s.row })));
  const top = all.sort((a, b) => b.row.compositeScore - a.row.compositeScore)[0];
  return top && { condition: top.condition, score: top.row.compositeScore, entry: top.row.entry,
    tracks: Object.fromEntries(Object.entries(top.row.tracks).map(([id, t]) => [id, { meanDist: t.meanDist, meanDur: t.meanDur }])) };
};

const size = Math.max(...[...models.values()].flatMap((m) => Object.values(m.sessions).map((s) => s.length)));
const rows = [];
for (const m of models.values()) {
  const complete = CONDITIONS.every((c) => m.sessions[c]?.length === size) && Object.values(m.launcher).every((l) => l.length === size);
  if (!complete && !partial) throw Error(`${m.model} is missing sessions`);
  const main = m.sessions[HEADLINE] ?? [];
  if (!main.length) continue;
  const best = main.map((s) => s.row).filter((r) => r.ok).sort((a, b) => b.compositeScore - a.compositeScore)[0];
  const tracks = Object.fromEntries(ALL_TRACKS.map((id) => [id, {
    metric: best?.tracks[id].metric,
    ...Object.fromEntries(METRICS.map((k) => [k, mean(main.map((s) => s.row.tracks?.[id]?.[k] ?? 0))])),
  }]));
  rows.push({
    model: m.model, provider: m.provider, complete, compositeScore: mean(main.map((s) => s.row.compositeScore)),
    scores: Object.fromEntries(CONDITIONS.map((c) => [c, (m.sessions[c] ?? []).sort((a, b) => a.replicate - b.replicate).map((s) => s.row.compositeScore)])),
    launcher: Object.fromEntries(Object.entries(m.launcher).map(([k, l]) => [k, l.length ? { score: mean(l.map((x) => x.score)), distance: mean(l.map((x) => x.distance)) } : null])),
    ok: Boolean(best), printable: strongest(m), entry: best?.entry, tracks: best ? tracks : {}, usage: m.usage,
  });
}
rows.sort((a, b) => b.compositeScore - a.compositeScore);
[...rows].sort((a, b) => a.model.localeCompare(b.model)).forEach((r, i) => { for (const e of [r.entry, r.printable?.entry]) if (e) e.color = COLORS[i % COLORS.length]; });
fs.writeFileSync(fileURLToPath(new URL("./leaderboard.json", import.meta.url)), JSON.stringify({ study: path.basename(study), simHash, headline: HEADLINE, sessionsPerCondition: size, models: rows }, null, 1) + "\n");
for (const r of rows) console.log(String(r.compositeScore).padStart(5), r.model, r.complete ? "" : "(partial)", JSON.stringify(r.scores), JSON.stringify(r.launcher), `${r.usage.inputTokens} in / ${r.usage.outputTokens} out / ${r.usage.reasoningTokens} thinking`);
