// CLI wrapper: `node bench/cli-svg.js <submission.json> [out.svg]`
import fs from "node:fs";
import { compileSubmission } from "./schema.js";
import { buildPrintableSvg } from "./export-svg.js";

const inFile = process.argv[2];
if (!inFile) {
  console.error("Usage: node bench/cli-svg.js <submission.json> [out.svg]");
  process.exit(1);
}
const compiled = compileSubmission(fs.readFileSync(inFile, "utf8"));
if (!compiled.ok) {
  console.error("Validation failed:", compiled.code, compiled.error);
  process.exit(1);
}
const out = process.argv[3] || inFile.replace(/\.json$/i, "-A4.svg");
fs.writeFileSync(out, buildPrintableSvg(compiled.entry));
console.log("Exported printable 1:1 A4 SVG:", out);
