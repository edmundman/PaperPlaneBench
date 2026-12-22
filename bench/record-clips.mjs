// Record the site's task clips (docs/clips/<task>.mp4 and .jpg posters) from viewer/clip.js.
// Usage: node bench/record-clips.mjs [task ...] [--stills <folder>] [--jobs 4]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const { values, positionals } = parseArgs({ allowPositionals: true, options: { stills: { type: "string" }, jobs: { type: "string" } } });
const FPS = 30, HOLD = 40;
const { outputFiles } = await build({ entryPoints: [root + "viewer/clip.js"], bundle: true, write: false, minify: true, loader: { ".stl": "binary" }, logLevel: "error" });
const work = fs.mkdtempSync(path.join(os.tmpdir(), "clips-"));
fs.writeFileSync(work + "/clip.js", outputFiles[0].contents);
fs.writeFileSync(work + "/index.html", `<!doctype html><meta charset="utf-8"><style>
html,body,#stage{margin:0;width:100%;height:100%;overflow:hidden;position:relative}canvas{width:100%;height:100%;display:block}
.airlabels{position:absolute;inset:0;font:600 21px/1 system-ui,sans-serif}
.airlabels>div{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;padding:7px 11px;border-radius:7px;background:var(--ink);color:#fff}
.airlabels>div[hidden]{display:none}.airlabels b{font-weight:800;margin-left:5px}
</style><div id="stage"></div><script src="clip.js"></script>`);
const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-swiftshader"] });

async function record(name) {
  const hero = name === "hero", id = hero ? "wr_distance" : name;
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on("pageerror", (e) => console.error(name, e));
  await page.goto("file://" + work + "/index.html");
  const info = await page.evaluate(([id, labels]) => window.setup(id, { labels }), [id, !hero]);
  console.log(name, JSON.stringify(info));
  if (values.stills) {
    fs.mkdirSync(values.stills, { recursive: true });
    for (const u of [0.02, 0.45, 1]) {
      await page.evaluate((u) => window.draw(u), u);
      await page.screenshot({ path: path.join(values.stills, `${name}-${u}.jpg`), quality: 80 });
    }
    return page.close();
  }
  const frames = path.join(work, name), out = root + "docs/clips/";
  fs.mkdirSync(frames);
  fs.mkdirSync(out, { recursive: true });
  // Between half speed and real time, 4 to 7 seconds of flight.
  const count = Math.round(FPS * Math.min(7, Math.max(4, info.duration * 1.6)));
  for (let i = 0; i < count; i++) {
    await page.evaluate((u) => window.draw(u), i / (count - 1));
    await page.screenshot({ path: path.join(frames, String(i).padStart(4, "0") + ".jpg"), quality: 92 });
  }
  const last = path.join(frames, String(count - 1).padStart(4, "0") + ".jpg");
  fs.copyFileSync(last, out + name + ".jpg");
  await page.close();
  execFileSync("ffmpeg", ["-y", "-v", "error", "-framerate", String(FPS), "-i", frames + "/%04d.jpg", "-vf", `tpad=stop_mode=clone:stop=${HOLD}`,
    "-c:v", "libx264", "-threads", "2", "-pix_fmt", "yuv420p", "-crf", "26", "-preset", "slow", "-movflags", "+faststart", out + name + ".mp4"], { stdio: "inherit" });
}

const probe = await browser.newPage();
await probe.goto("file://" + work + "/index.html");
const all = [...(await probe.evaluate(() => window.clips)), "hero"];
await probe.close();
const queue = positionals.length ? [...positionals] : [...all];
if (queue.some((n) => !all.includes(n))) throw Error("Unknown clip. Choose from: " + all.join(", "));
await Promise.all(Array.from({ length: Number(values.jobs ?? 4) }, async () => { while (queue.length) await record(queue.shift()); }));
await browser.close();
fs.rmSync(work, { recursive: true, force: true });
