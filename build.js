import { build } from "esbuild";
import fs from "node:fs";

const js = (
  await build({
    entryPoints: ["viewer/app.js"],
    bundle: true,
    loader: { ".md": "text" },
    write: false,
    minify: true,
  })
).outputFiles[0].text;

fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync(
  "dist/race.html",
  fs.readFileSync("viewer/index.html", "utf8").replace("JS_HERE", () => js),
);
const kb = (fs.statSync("dist/race.html").size / 1024).toFixed(0);
console.log(`Built dist/race.html (${kb} KB)`);
