// PaperPlaneBench Interactive Leaderboard + 3D Plane Inspector + 3D Race Arena
import resultsData from "../bench/results.json" with { type: "json" };
import { TRACKS, ALL_TRACKS, judgeSubmission } from "../bench/judge.js";
import { buildPrintableSvg } from "../bench/export-svg.js";
import { replay } from "../sim/sheet.js";
import { panels } from "../sim/model.js";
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

let customRecords = [];
let filterMode = "all";
let sortKey = "composite";
let selectedRec = null;

// 3D Inspector Orbit State
let pvYaw = 0.72, pvPitch = 0.52, pvDrag = null;

// 3D Race State
let raceInit = false;
let scene = null;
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

function allRecords() {
  return [...customRecords, ...(resultsData.entries || [])];
}

function flyableRecords() {
  return allRecords().filter((e) => e.ok && e.entry);
}

function trackVal(rec, key) {
  if (key === "composite") return rec.compositeScore || 0;
  const tr = rec.tracks?.[key];
  if (!tr) return -1;
  return tr.metric === "dur" ? tr.meanDur : tr.metric === "effectiveDist" ? tr.meanEffDist : tr.meanDist;
}

function fmtTrack(rec, key) {
  const tr = rec.tracks?.[key];
  if (!tr) return "—";
  if (tr.metric === "dur") return `${tr.meanDur.toFixed(1)}s`;
  if (tr.metric === "effectiveDist") return `${tr.meanEffDist.toFixed(1)}m`;
  return `${tr.meanDist.toFixed(1)}m`;
}

// --- 3D FOLDED PLANE PREVIEW (Lightweight Canvas Projection) ---
function getFaces(entry) {
  if (Array.isArray(entry.actions) && entry.actions.length) {
    return replay(entry.actions, Boolean(entry.landscape)).at(-1);
  }
  if (Array.isArray(entry.d)) {
    return panels(entry.d).map((p) => p.pts || p);
  }
  return [];
}

function renderPreview3D() {
  const cv = $("pv3d");
  if (!cv || !selectedRec?.entry) return;
  const r = cv.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(120, Math.round(r.width));
  const h = Math.max(120, Math.round(r.height));
  if (cv.width !== w * dpr || cv.height !== h * dpr) {
    cv.width = w * dpr;
    cv.height = h * dpr;
  }
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const faces = getFaces(selectedRec.entry);
  if (!faces.length) return;

  const cy = Math.cos(pvYaw), sy = Math.sin(pvYaw);
  const cp = Math.cos(pvPitch), sp = Math.sin(pvPitch);
  const proj = (p) => {
    const x1 = p[0] * cy - p[1] * sy;
    const y1 = p[0] * sy + p[1] * cy;
    const z1 = p[2] || 0;
    return [x1, y1 * sp - z1 * cp, y1 * cp + z1 * sp];
  };

  const allP = faces.flat().map(proj);
  const xs = allP.map((p) => p[0]), ys = allP.map((p) => p[1]);
  const span = Math.max(1e-4, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const sc = (Math.min(w, h) * 0.72) / span;
  const cx = w / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * sc;
  const cy0 = h / 2 + 6 - ((Math.max(...ys) + Math.min(...ys)) / 2) * sc;
  const accent = selectedRec.entry.color || "#6366f1";

  const sorted = faces
    .map((f) => {
      const pts = f.map(proj);
      const depth = pts.reduce((a, p) => a + p[2], 0) / pts.length;
      return { depth, pts };
    })
    .sort((a, b) => a.depth - b.depth);

  for (const f of sorted) {
    ctx.beginPath();
    f.pts.forEach((p, i) => {
      const sx = cx + p[0] * sc, sy0 = cy0 + p[1] * sc;
      if (i === 0) ctx.moveTo(sx, sy0);
      else ctx.lineTo(sx, sy0);
    });
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = 0.88;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
}

function renderInspector(rec) {
  selectedRec = rec;
  if (!rec) return;
  const ok = Boolean(rec.ok && rec.entry);
  const hasGeom = Boolean(rec.entry && Array.isArray(rec.entry.actions) && rec.entry.actions.length);
  const e = rec.entry || { name: `FAILED: ${rec.code || "INVALID"}`, color: "#ef4444" };
  $("insModel").textContent = `${rec.model} · ${rec.mode || "baseline"}`;
  $("insName").textContent = ok ? e.name : `${e.name} (DISQUALIFIED)`;
  $("insScore").textContent = `${(rec.compositeScore || 0).toFixed(1)}/100`;

  // Crease pattern SVG preview (even for failed fold-audit planes!)
  if (hasGeom) {
    $("pvCrease").innerHTML = buildPrintableSvg(e);
  } else if (!ok) {
    $("pvCrease").innerHTML = `<small style="color:#dc2626;font-family:monospace;text-align:center;padding:8px">Validation Failed<br>${rec.code || "ERROR"}</small>`;
  } else {
    $("pvCrease").innerHTML = '<small style="color:#94a3b8;font-family:monospace">Classic Dart Template</small>';
  }
  if (ok || hasGeom) renderPreview3D();
  else {
    const cv = $("pv3d");
    if (cv) cv.getContext("2d").clearRect(0, 0, cv.width, cv.height);
  }

  // Badges
  const pills = [];
  if (!ok) pills.push(`<span class="pill" style="background:#fef2f2;color:#dc2626">FAIL: ${rec.code || "INVALID"}</span>`);
  if (ok || hasGeom) {
    pills.push(
      `<span class="pill">${e.landscape ? "Landscape A4" : "Portrait A4"}</span>`,
      `<span class="pill">${e.actions ? e.actions.length : 5} folds</span>`,
      `<span class="pill">${e.maxLayers || 6} ply max</span>`,
      `<span class="pill">${e.keelMm || 20}mm keel</span>`,
    );
  }
  if (rec.validRate != null && !rec.isReference) {
    pills.push(`<span class="pill ${rec.validRate > 0 ? "win" : ""}">${rec.validRate}% valid</span>`);
  }
  if (rec.usage?.apiTimeSec) {
    const totTok = (rec.usage.inputTokens || 0) + (rec.usage.outputTokens || 0) + (rec.usage.reasoningTokens || 0);
    pills.push(`<span class="pill llm">${rec.usage.apiTimeSec}s · ${(totTok / 1000).toFixed(1)}k tok</span>`);
  }
  $("insMeta").innerHTML = pills.join("");
  $("insReason").textContent = ok
    ? e.reasoning || (rec.isReference ? "Reference benchmark baseline plane." : "No reasoning notes provided.")
    : `DISQUALIFIED [${rec.code}]: ${rec.error || rec.feedback || "Failed physical validation."}` + (e.reasoning ? `\n\nModel notes: ${e.reasoning}` : "");

  // Iterative Turn Chart
  if (Array.isArray(rec.history) && rec.history.length > 1) {
    $("insTurnsWrap").style.display = "block";
    const maxS = Math.max(25, ...rec.history.map((h) => h.compositeScore || 0));
    $("insTurns").innerHTML = rec.history
      .map((h) => {
        const pct = h.ok ? Math.max(12, Math.round((h.compositeScore / maxS) * 100)) : 12;
        return `<div class="turnBar" title="Turn ${h.turn}: ${h.ok ? h.compositeScore + "/100 (" + h.name + ")" : "FAIL " + h.code}"><i class="${h.ok ? "" : "fail"}" style="height:${pct}%"></i><small>T${h.turn}</small></div>`;
      })
      .join("");
  } else {
    $("insTurnsWrap").style.display = "none";
  }

  // Per-track score cards
  $("insTracks").innerHTML = ok
    ? ALL_TRACKS.map((tid) => {
        const tr = rec.tracks?.[tid];
        if (!tr) return "";
        return `<div class="tCard"><span>${tr.score}</span><small>${TRACKS[tid].label.split(" (")[0]}</small><strong>${fmtTrack(rec, tid)}</strong></div>`;
      }).join("")
    : "";

  $("insRaceBtn").disabled = !ok;
  $("insSvgBtn").disabled = !(ok && Array.isArray(e.actions));
  renderBoardTable();
}

function renderBoardTable() {
  const list = allRecords()
    .filter((r) => {
      if (filterMode === "all") return true;
      if (filterMode === "ref") return r.isReference;
      if (filterMode === "agentic") return !r.isReference && String(r.mode || "").includes("agentic");
      if (filterMode === "iterative") return !r.isReference && String(r.mode || "").includes("iterative");
      if (filterMode === "zero-shot") return !r.isReference && String(r.mode || "").includes("zero-shot");
      return !r.isReference;
    })
    .sort((a, b) => trackVal(b, sortKey) - trackVal(a, sortKey));

  if (!selectedRec || !list.includes(selectedRec)) selectedRec = list[0];

  $("boardBody").innerHTML = list
    .map((r, i) => {
      const sel = r === selectedRec ? "sel" : "";
      const ref = r.isReference ? "ref" : "";
      const mLabel = r.isReference
        ? "REF"
        : String(r.mode || "").includes("agentic")
          ? "AGENTIC"
          : String(r.mode || "").includes("iterative")
            ? "ITER+VIS"
            : "ZERO-SHOT";
      const pillCls = r.isReference ? "pill" : mLabel === "AGENTIC" ? "pill win" : "pill llm";
      const tag = `<span class="${pillCls}">${mLabel}</span>`;
      const pct = Math.min(100, Math.round(r.compositeScore));
      const dotCol = r.ok && r.entry ? r.entry.color || "#6366f1" : "#ef4444";
      const planeCell = r.ok && r.entry
        ? r.entry.name
        : `${r.entry?.name ? r.entry.name + " " : ""}<span class="pill" style="background:#fef2f2;color:#dc2626">FAIL: ${r.code || "INVALID"}</span>`;
      return (
        `<tr data-idx="${i}" class="${sel} ${ref}">` +
        `<td class="num">${i + 1}</td>` +
        `<td><div class="mcell"><span class="dot" style="background:${dotCol}"></span><strong>${r.model}</strong> ${tag}</div></td>` +
        `<td>${planeCell}</td>` +
        `<td class="num"><div class="scoreBar"><div class="barTrack"><div class="barFill" style="width:${pct}%"></div></div><strong>${(r.compositeScore || 0).toFixed(1)}</strong></div></td>` +
        ALL_TRACKS.map((tid) => `<td class="num">${fmtTrack(r, tid)}</td>`).join("") +
        `</tr>`
      );
    })
    .join("");

  $("boardBody").querySelectorAll("tr").forEach((tr, i) => {
    tr.onclick = () => renderInspector(list[i]);
  });
}

// --- TAB SWITCHING ---
function showTab(name) {
  const isRace = name === "race";
  $("tabBoard").classList.toggle("active", !isRace);
  $("tabRace").classList.toggle("active", isRace);
  $("viewBoard").classList.toggle("active", !isRace);
  $("viewRace").classList.toggle("active", isRace);
  if (isRace) {
    if (!raceInit) {
      raceInit = true;
      scene = field($("stage"));
      syncSliders();
      simulate(true);
    } else {
      window.dispatchEvent(new Event("resize"));
      paint();
    }
  } else {
    stop();
    renderPreview3D();
  }
}

$("tabBoard").onclick = () => showTab("board");
$("tabRace").onclick = () => showTab("race");

document.querySelectorAll(".chip").forEach((btn) => {
  btn.onclick = () => {
    filterMode = btn.dataset.filter;
    document.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === btn));
    renderBoardTable();
  };
});

document.querySelectorAll("thead th[data-sort]").forEach((th) => {
  th.onclick = () => {
    sortKey = th.dataset.sort;
    renderBoardTable();
  };
});

// 3D Preview drag-to-orbit
$("pv3d").addEventListener("pointerdown", (e) => {
  $("pv3d").setPointerCapture(e.pointerId);
  pvDrag = [e.clientX, e.clientY, pvYaw, pvPitch];
});
$("pv3d").addEventListener("pointermove", (e) => {
  if (!pvDrag) return;
  pvYaw = pvDrag[2] - (e.clientX - pvDrag[0]) * 0.012;
  pvPitch = Math.max(-1.2, Math.min(1.4, pvDrag[3] + (e.clientY - pvDrag[1]) * 0.012));
  renderPreview3D();
});
$("pv3d").addEventListener("pointerup", () => (pvDrag = null));

$("insRaceBtn").onclick = () => {
  const targetName = selectedRec?.entry?.name;
  showTab("race");
  const idx = runs.findIndex((r) => r.name === targetName);
  if (idx >= 0) {
    focus = idx;
    $("cam").value = "Chase";
    scene.view("Chase", idx);
    t = 0;
    play();
  }
};

$("insSvgBtn").onclick = () => {
  const e = selectedRec?.entry;
  if (!e || !Array.isArray(e.actions)) return;
  const a = document.createElement("a");
  a.download = `${e.name.replace(/[^a-z0-9-_]+/gi, "-")}-A4.svg`;
  a.href = URL.createObjectURL(new Blob([buildPrintableSvg(e)], { type: "image/svg+xml" }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

// --- 3D RACE ARENA ---
function stop() {
  cancelAnimationFrame(raf);
  playing = false;
  if ($("play")) $("play").textContent = "Play";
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
  const planes = flyableRecords().map((r) => r.entry);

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
      if (hit >= 0) {
        const pre = path.slice(0, hit + 1);
        const st0 = pre[pre.length - 1];
        // Realistic ceiling bonk + tumble/fall to the floor!
        const fall = [];
        let x = st0.pos[0], y = st0.pos[1], z = tr.ceilingM;
        let vx = (st0.vel?.[0] ?? 4) * 0.22;
        let vy = (st0.vel?.[1] ?? 0) * 0.35;
        let vz = -0.8;
        let tFall = st0.t;
        const dtF = 0.02;
        const q0 = st0.q || [1, 0, 0, 0];
        let step = 0;
        while (z > 0.02 && step < 180) {
          step++;
          tFall += dtF;
          vx *= 0.94;
          vy *= 0.94;
          vz = Math.max(-3.6, vz - 7.5 * dtF); // flutter drag-limited fall
          x += vx * dtF;
          y += vy * dtF;
          z = Math.max(0, z + vz * dtF);
          // Nose-down tumble quaternion perturbation
          const a = Math.min(1.4, step * 0.06);
          const ca = Math.cos(a * 0.5), sa = Math.sin(a * 0.5);
          const q = [
            q0[0] * ca - q0[2] * sa,
            q0[1] * ca + q0[3] * sa,
            q0[2] * ca + q0[0] * sa,
            q0[3] * ca - q0[1] * sa,
          ];
          const qn = Math.hypot(...q) || 1;
          fall.push({
            ...st0,
            t: tFall,
            pos: [x, y, z],
            vel: [vx, vy, vz],
            speed: Math.hypot(vx, vy, vz),
            q: q.map((v) => v / qn),
          });
        }
        path = [...pre, ...fall];
      }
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
  scene.setCeiling(tr.ceilingM || 0);
  scene.amplify(gain);
  focus = 0;
  $("cam").value = "Pack";
  scene.view("Pack", 0);
  t = preview ? Math.min(duration, 0.5) : 0;
  paint();
}

function paint() {
  if (!scene) return;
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

$("cam").onchange = (e) => { scene?.view(e.target.value, focus); paint(); };
$("size").onclick = () => {
  const big = $("size").textContent === "1×";
  scene?.scale(big ? 4.2 : 1);
  $("size").textContent = big ? "4.2×" : "1×";
};
$("amplify").onclick = () => {
  gain = gain === 1 ? 4 : gain === 4 ? 8 : 1;
  scene?.amplify(gain);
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
  if (!r || !Array.isArray(r.actions)) return;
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
    const rec = { isReference: false, model, provider: "browser", mode: "live-paste", validRate: 100, ...res };
    customRecords = [rec, ...customRecords.filter((p) => p.entry.name !== res.entry.name)];
    renderBoardTable();
    simulate(false);
    play();
  }
};

// Boot on Leaderboard tab
renderInspector(allRecords().find((r) => !r.isReference) || allRecords()[0]);
window.addEventListener("resize", renderPreview3D);
