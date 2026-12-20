// Explicit provider and model required. This command never imports previous results.
import { main } from "./experiments.mjs";
await main(["--turns", "5", "--vision", ...process.argv.slice(2)]);
