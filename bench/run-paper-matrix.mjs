// Run one model at a time. Rotate condition order across replicate blocks.
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { main } from "./experiments.mjs";

const string = { type: "string" };
const { values } = parseArgs({ options: {
  provider: string, model: string, repeats: string, out: string, tracks: string, "base-url": string,
} });
const repeats = Number(values.repeats);
if (!Number.isSafeInteger(repeats) || repeats < 1) throw Error("Set --repeats to the planned number of sessions per condition");
const shared = Object.entries(values).filter(([key]) => key !== "repeats").flatMap(([key, val]) => ["--" + key, val]);
const group = randomUUID();
const arms = [[], ["--turns", "5", "--independent"], ["--turns", "5"], ["--turns", "5", "--vision"]];
for (let i = 0; i < repeats; i++) {
  for (let j = 0; j < arms.length; j++)
    await main([...shared, ...arms[(i + j) % arms.length]], { group, replicate: i + 1 });
}
