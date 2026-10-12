#!/usr/bin/env node
/**
 * Type-check gate: fails only when a file has MORE tsc errors than the committed baseline
 * (scripts/tsc-baseline.json), so legacy errors don't block CI but new ones do.
 *   node scripts/tsc-baseline.mjs           check against baseline
 *   node scripts/tsc-baseline.mjs --update  rewrite the baseline (do this after fixing errors)
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = join(root, "scripts", "tsc-baseline.json");

const res = spawnSync("npx", ["tsc", "--noEmit", "-p", "."], { cwd: root, encoding: "utf8", shell: process.platform === "win32" });
const out = `${res.stdout ?? ""}${res.stderr ?? ""}`;
const counts = {};
for (const line of out.split("\n")) {
  const m = line.match(/^(.+?)\(\d+,\d+\): error TS\d+:/);
  if (m) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);

if (process.argv.includes("--update")) {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(baselinePath, JSON.stringify(sorted, null, 2) + "\n");
  console.log(`Baseline updated: ${total} errors in ${Object.keys(counts).length} files.`);
  process.exit(0);
}

const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, "utf8")) : {};
const regressions = Object.entries(counts).filter(([f, n]) => n > (baseline[f] ?? 0));
const baselineTotal = Object.values(baseline).reduce((a, b) => a + b, 0);

if (regressions.length) {
  console.error("New TypeScript errors (file: now > baseline):");
  for (const [f, n] of regressions) console.error(`  ${f}: ${n} > ${baseline[f] ?? 0}`);
  process.exit(1);
}
console.log(`tsc OK: ${total} errors (baseline ${baselineTotal}), none new.`);
if (total < baselineTotal) console.log("Errors went down: run `npm run typecheck:update-baseline` to lock it in.");
