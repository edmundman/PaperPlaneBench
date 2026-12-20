// Legacy suite merged old scores and unequal tasks. Run the controlled generalist
// matrix here and collect specialist sessions separately with runner.js.
import { runMatrix } from "./run-paper-matrix.mjs";
const { failures } = await runMatrix(process.argv.slice(2));
if (failures.length) process.exitCode = 1;
