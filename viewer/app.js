// PaperPlaneBench Barebones 3D Race Viewer
import resultsData from "../bench/results.json" with { type: "json" };
import { TRACKS, ALL_TRACKS, judgeSubmission } from "../bench/judge.js";
import { buildPrintableSvg } from "../bench/export-svg.js";
import { paper, tips } from "../sim/paper.js";
import { fly, sample } from "../sim/panelFlight.js";
import { field } from "../sim/field.js";

const $ = (id) => document.getElementById(id);
if (resultsData.simHash && $("simBadge")) {
  $("simBadge").textContent = `Realistic Flexible Paper · ${resultsData.simHash}`;
}
const PRESETS = {
  cruiser: { speed: 11, angle: 12, wind: 0 },
  wr_distance: { speed: 32, angle: 38, wind: 0 },
  hang_time: { speed: 15, angle: 73, wind: 0 },
  ceiling_cap: { speed: 12, angle: 6, wind: 0 },
  crosswind: { speed: 13, angle: 12, wind: 2.5 },
  tail_payload: { speed: 12, angle: 12, wind: 0 },
  humid_thin: { speed: 16, angle: 16, wind: 0 },
};

let customPlanes = [];
let trackId = "cruiser";
let launch = { ...PRESETS.cruiser };
let runs = [];
let duration = 1;
let t = 0;
let playing = false;
let raf = 0;
let rate = 0.5;
let focus = 0;
let gain = 1;

const scene = field($("stage"));

function allPlanes() {
  const fromBench = (resultsData.entries || [])
    .filter((e) => e.ok && e.entry)
    .map((e) => ({ ...e.entry, benchScore: e.compositeScore }));
  return [...customPlanes, ...fromBench];
}

function stop() {
  cancelAnimationFrame(raf);
  playing = false;
  $("play").textContent = "Play";
}

function syncSliders() {
  $("speed").value = launch.speed;
  $("valSpeed").textContent = launch.speed + " m/s";
  $("angle").value = launch.angle;
  $("valAngle").textContent = launch.angle + "°";
  $("wind").value = launch.wind;
  $("valWind").textContent = launch.wind + " m/s";
}

function simulate(preview = true) {
  stop();
  const tr = TRACKS[trackId];
  $("tag").textContent = `REALISTIC FLEXIBLE PAPER  /  ${tr.label.toUpperCase()}`;
  const planes = allPlanes();

  runs = planes.map((r) => {
    let sh = paper(r, tr.options);
    if (tr.payload) {
      const b = sh.b;
      const m0 = b.mass, mp = tr.payload.massKg, mNew = m0 + mp;
      const dx = (mp * tr.payload.xBodyM) / mNew;
      sh = { ...sh, b: { ...b, mass: mNew, patches: (b.patches || []).map((p) => ({ ...p, r: [p.r[0] - dx, p.r[1], p.r[2]] })) } };
    }
    let path = fly(sh.b, {
      ...tr.flight,
      speed: launch.speed,
      angle: launch.angle,
      wind: launch.wind,
      sheet: sh,
      dt: 0.001,
    });
    if (tr.ceilingM) {
      const hit = path.findIndex((st) => st.pos[2] >= tr.ceilingM);
      if (hit >= 0) path = path.slice(0, hit + 1);
    }
    return { ...r, b: sh.b, sheet: sh, path, end: path.at(-1) };
  });

  duration = Math.max(0.1, ...runs.map((r) => r.end.t));
  $("runners").innerHTML = runs
    .map(
      (r, i) =>
        `<button class="runner" id="racer${i}"><b style="background:${r.color || "#6366f1"}">${i + 1}</b><span>${r.name}</span><small></small><strong></strong></button>`,
    )
    .join("");
  runs.forEach((_, i) => {
    $("racer" + i).onclick = () => {
      focus = i;
      $("cam").value = "Chase";
      scene.view("Chase", i);
      paint();
    };
  });

  scene.load(runs);
  scene.amplify(gain);
  focus = 0;
  $("cam").value = "Pack";
  scene.view("Pack", 0);
  t = preview ? Math.min(duration, 0.5) : 0;
  paint();
}

function paint() {
  scene.render(t);
  const live = runs.map((r) => sample(r.path, t));
  if (runs[focus]) {
    const [l, r] = tips(runs[focus].sheet, live[focus].flex);
    $("flexMeter").textContent =
      `${runs[focus].name} · Tip flex L ${l.toFixed(1)} mm / R ${r.toFixed(1)} mm` +
      (gain > 1 ? ` (visual ×${gain})` : "");
  }
  const order = live.map((_, i) => i).sort((a, b) => live[b].pos[0] - live[a].pos[0]);
  const done = t >= duration - 1e-4;
  runs.forEach((r, i) => {
    const el = $("racer" + i);
    const p = live[i];
    el.style.order = done ? order.indexOf(i) : i;
    el.classList.toggle("leader", done && order[0] === i);
    el.classList.toggle("follow", $("cam").value === "Chase" && focus === i);
    el.querySelector("small").textContent = p.t >= r.end.t ? `${r.end.t.toFixed(1)}s` : `${p.speed.toFixed(1)}m/s`;
    el.querySelector("strong").textContent = `${p.pos[0].toFixed(1)}m`;
  });
  $("time").textContent = `${t.toFixed(2)} / ${duration.toFixed(2)} s`;
  $("seek").value = Math.round((10000 * t) / duration);
  $("resultText").textContent = done && runs.length > 1
    ? `${runs[order[0]].name} wins at ${live[order[0]].pos[0].toFixed(1)} m (+${(live[order[0]].pos[0] - live[order[1]].pos[0]).toFixed(1)} m over ${runs[order[1]].name}).`
    : `Same release for all ${runs.length} planes · Realistic flexible paper · Click a plane to chase.`;
}

function play() {
  stop();
  if (t >= duration) t = 0;
  playing = true;
  $("play").textContent = "Pause";
  let prev = performance.now();
  function tick(now) {
    t = Math.min(duration, t + rate * Math.max(0, Math.min(0.2, (now - prev) / 1000)));
    prev = now;
    if (t >= duration) stop();
    paint();
    if (playing) raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);
}

$("cam").onchange = (e) => { scene.view(e.target.value, focus); paint(); };
$("size").onclick = () => {
  const big = $("size").textContent === "1×";
  scene.scale(big ? 4.2 : 1);
  $("size").textContent = big ? "4.2×" : "1×";
};
$("amplify").onclick = () => {
  gain = gain === 1 ? 4 : gain === 4 ? 8 : 1;
  scene.amplify(gain);
  $("amplify").textContent = `Flex ${gain}×`;
  paint();
};
$("play").onclick = () => (playing ? stop() : play());
$("rewind").onclick = () => { stop(); t = 0; paint(); };
$("launch").onclick = () => { t = 0; play(); };
$("rate").onclick = () => {
  rate = rate === 0.5 ? 1 : rate === 1 ? 2 : rate === 2 ? 0.25 : 0.5;
  $("rate").textContent = `${rate}×`;
};
$("seek").oninput = (e) => { stop(); t = (duration * Number(e.target.value)) / 10000; paint(); };
$("track").onchange = (e) => {
  trackId = e.target.value;
  launch = { ...PRESETS[trackId] };
  syncSliders();
  simulate(true);
};
$("reset").onclick = () => {
  launch = { ...PRESETS[trackId] };
  syncSliders();
  simulate(true);
};
for (const k of ["speed", "angle", "wind"]) {
  $(k).oninput = () => { launch[k] = +$(k).value; syncSliders(); };
  $(k).onchange = () => simulate(true);
}

$("copyPrompt").onclick = async () => {
  try {
    await navigator.clipboard.writeText(resultsData.prompt || "");
    $("copyPrompt").textContent = "Copied ✓";
    setTimeout(() => ($("copyPrompt").textContent = "Copy prompt"), 1500);
  } catch {}
};

$("dlSvg").onclick = () => {
  const r = runs[focus];
  if (!r) return;
  const a = document.createElement("a");
  a.download = `${r.name.replace(/[^a-z0-9-_]+/gi, "-")}-A4.svg`;
  a.href = URL.createObjectURL(new Blob([buildPrintableSvg(r)], { type: "image/svg+xml" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

$("judgeBtn").onclick = () => {
  const raw = $("jsonInput").value.trim();
  if (!raw) return;
  const model = $("modelName").value.trim() || "Custom LLM";
  const res = judgeSubmission(raw, { tracks: ALL_TRACKS, meta: { model, color: "#9333ea" }, quick: true });
  $("judgeOut").style.display = "block";
  $("judgeOut").textContent = res.feedback;
  if (res.ok) {
    customPlanes = [res.entry, ...customPlanes.filter((p) => p.name !== res.entry.name)];
    simulate(false);
    play();
  }
};

syncSliders();
simulate(true);
