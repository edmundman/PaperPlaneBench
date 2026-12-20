import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runAgenticEval } from "./agent.js";
import { computeSimHash, evaluateReferences, loadSystemPrompt, runIterativeEval } from "./runner.js";
import { ALL_TRACKS, CORE_TRACKS, FINAL_SEEDS, TRACKS, SIM_VERSION, judgeSubmission, stockFor } from "./judge.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const digest = data => createHash("sha256").update(data).digest("hex");

export function manifest() {
  const files = ["bench/runner.js", "bench/agent.js", "bench/experiments.mjs", "bench/run-paper-matrix.mjs", "bench/render-feedback.mjs",
    "bench/prompt.md", "sim/baselines.json", "package-lock.json"];
  const hashes = Object.fromEntries(files.map(f => [f, digest(fs.readFileSync(path.join(root, f)))]));
  let revision = null;
  try {
    revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch { /* source archives have no Git metadata */ }
  return {
    version: SIM_VERSION, simHash: computeSimHash(), hashes, revision,
    runtime: { node: process.version, platform: process.platform, arch: process.arch },
    prompt: loadSystemPrompt(), tracks: TRACKS, seeds: FINAL_SEEDS,
  };
}

function save(folder, metadata, config, entries) {
  const file = path.join(folder, randomUUID() + ".json");
  fs.writeFileSync(file, JSON.stringify({ ...metadata, created: new Date().toISOString(), config, entries }, null, 2),
    { flag: "wx", mode: 0o600 });
  console.log("Saved", file);
  for (const row of entries) console.log(row.model, row.mode, row.compositeScore, row.code ?? "");
  return file;
}

export async function main(args, block = {}) {
  const string = { type: "string" }, flag = { type: "boolean" };
  const { values: v } = parseArgs({ args, options: {
    provider: string, model: string, "base-url": string, dir: string, tracks: string, mode: string,
    turns: string, repeats: string, out: string, vision: flag, independent: flag, agentic: flag,
    references: flag, "max-tools": string,
  } });
  const tracks = !v.tracks || v.tracks === "all" ? ALL_TRACKS : v.tracks === "core" ? CORE_TRACKS : v.tracks.split(",");
  stockFor(tracks);
  const task = v.mode ?? "generalist";
  const repeats = Number(v.repeats ?? 1), turns = Number(v.turns ?? 1), maxSteps = Number(v["max-tools"] ?? 10);
  if (![turns, repeats, maxSteps].every(n => Number.isSafeInteger(n) && n > 0) ||
      !["generalist", "specialist"].includes(task) || (v.vision && v.independent) ||
      (v.agentic && (v.turns || v.vision || v.independent)) || (!v.agentic && v["max-tools"]) ||
      ((v.vision || v.independent) && turns === 1)) throw Error("Invalid protocol settings");
  if (v.dir || v.references) {
    if (v.provider || v.model || v.agentic || task !== "generalist" || turns !== 1 || repeats !== 1)
      throw Error("Use separate commands for offline and model runs");
  } else if (!["openai", "anthropic", "gemini"].includes(v.provider) || !v.model) {
    throw Error("Specify --dir, --references, or --provider and --model");
  }
  const folder = path.resolve(v.out ?? path.join(root, "runs"));
  fs.mkdirSync(folder, { recursive: true });
  const metadata = manifest();
  const files = [];
  if (v.dir || v.references) {
    const entries = v.references ? evaluateReferences(tracks) : [];
    if (v.dir) for (const file of fs.readdirSync(v.dir).filter(f => f.endsWith(".json")).sort()) {
      const finalRaw = fs.readFileSync(path.join(v.dir, file), "utf8");
      const model = path.basename(file, ".json");
      entries.push({ model, provider: "submission", mode: "offline", finalRaw,
        ...judgeSubmission(finalRaw, { tracks, meta: { model } }) });
    }
    if (!entries.length) throw Error("No JSON designs found");
    files.push(save(folder, metadata, { task, tracks }, entries));
    return files;
  }
  const group = block.group ?? randomUUID();
  for (let replicate = 1; replicate <= repeats; replicate++) {
    for (const subset of task === "specialist" ? tracks.map(id => [id]) : [tracks]) {
      const settings = { provider: v.provider, model: v.model, tracks: subset, baseUrl: v["base-url"] };
      const config = { group, replicate: block.replicate ?? replicate, task, tracks: subset, requestedTracks: tracks, provider: v.provider,
        model: v.model, budget: v.agentic ? { tools: maxSteps } : { turns },
        condition: v.agentic ? "agentic" : v.vision ? "vision" : v.independent ? "independent" : turns === 1 ? "zero-shot" : "text",
        endpointOrigin: settings.baseUrl ? new URL(settings.baseUrl).origin : undefined };
      try {
        const row = v.agentic ? await runAgenticEval({ ...settings, maxSteps })
          : await runIterativeEval({ ...settings, turns, vision: v.vision, independent: v.independent });
        files.push(save(folder, metadata, config, [row]));
      } catch (error) {
        save(folder, metadata, { ...config, incomplete: true }, []);
        throw error;
      }
    }
  }
  return files;
}
