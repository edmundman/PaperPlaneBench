// Record a 3D Race comparison MP4 video from the barebones PaperPlaneBench 3D viewer!
// Usage:
//   node bench/record-race.mjs [--track cruiser|wr_distance|hang_time] [--frames 180] [--out bench/race.mp4]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const getArg = (flag, def) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const track = getArg("--track", "cruiser");
const totalFrames = Number(getArg("--frames", "180"));
const outMp4 = path.resolve(rootDir, getArg("--out", "bench/race.mp4"));
const htmlPath = path.join(rootDir, "dist/race.html");
const tmpDir = path.join(__dirname, ".frames-tmp");

if (!fs.existsSync(htmlPath)) {
  console.log("dist/race.html not found — building first...");
  execFileSync("node", ["build.js"], { cwd: rootDir, stdio: "inherit" });
}

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  const alt = path.resolve(rootDir, "../work/node_modules/playwright/index.mjs");
  if (fs.existsSync(alt)) ({ chromium } = await import(alt));
  else throw new Error("Playwright not installed. Run `npm install` and `npx playwright install chromium`.");
}

fs.rmSync(tmpDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });

const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => console.error("pageerror:", e));
  await page.goto("file://" + htmlPath, { waitUntil: "load" });
  await page.addStyleTag({ content: "*{transition:none!important}" });

  await page.click("#tabRace");
  await page.waitForTimeout(300);
  await page.selectOption("#track", track);
  await page.waitForTimeout(400);

  const info = await page.evaluate(() => {
    const seek = document.getElementById("seek");
    seek.value = 10000;
    seek.dispatchEvent(new Event("input"));
    const runners = [...document.querySelectorAll("#runners .runner")];
    let bestIdx = 0, bestDist = -1e9;
    const summary = runners.map((btn, i) => {
      const name = btn.querySelector("span")?.textContent?.trim() || `Plane ${i}`;
      const dist = parseFloat(btn.querySelector("strong")?.textContent || "0");
      if (dist > bestDist) { bestDist = dist; bestIdx = i; }
      return `${name}: ${dist.toFixed(1)}m`;
    });
    seek.value = 0;
    seek.dispatchEvent(new Event("input"));
    return { bestIdx, summary };
  });

  console.log(`Recording track="${track}" (${totalFrames} frames)`);
  console.log("Standings:", info.summary.join(" | "));

  await page.selectOption("#cam", "Pack");
  const chaseAt = Math.round(totalFrames * 0.16);
  const aerialAt = Math.round(totalFrames * 0.82);

  for (let i = 0; i < totalFrames; i++) {
    if (i === chaseAt) await page.click("#racer" + info.bestIdx);
    if (i === aerialAt) await page.selectOption("#cam", "Aerial");
    await page.evaluate(
      ({ i, totalFrames }) => {
        const slowEnd = Math.round(totalFrames * 0.18);
        const u = i < slowEnd ? (i / slowEnd) * 0.14 : 0.14 + ((i - slowEnd) / Math.max(1, totalFrames - slowEnd - 6)) * 0.86;
        const seek = document.getElementById("seek");
        seek.value = Math.min(10000, Math.round(u * 10000));
        seek.dispatchEvent(new Event("input"));
      },
      { i, totalFrames },
    );
    await page.screenshot({ path: path.join(tmpDir, String(i).padStart(4, "0") + ".jpg"), quality: 90 });
  }
} finally {
  await browser.close();
}

execFileSync(
  "ffmpeg",
  ["-y", "-framerate", "30", "-i", path.join(tmpDir, "%04d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "21", "-movflags", "+faststart", outMp4],
  { stdio: "inherit" },
);
fs.rmSync(tmpDir, { recursive: true, force: true });
console.log("Saved 3D race video:", outMp4);
