#!/usr/bin/env bun
/**
 * Write the famous-theme goldens, one per pair, side given as input and base polarity: the
 * light-based builds to `test/fixtures/famous-themes/`, the dark-based to
 * `test/fixtures/famous-themes-dark-base/`. Rerun only on purpose, after a change meant to move a scoreboard colour, and review the
 * diff in the pull request. Refuses a dirty tree, so a golden never pins uncommitted code.
 * `bun scripts/benchmark/capture-famous-goldens.ts [--allow-dirty]`
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { GOLDEN_DIRS, famousGoldens, goldenFileName, serializeGolden } from "./famous-goldens";

const root = resolve(import.meta.dir, "..", "..");
if (!process.argv.includes("--allow-dirty")) {
  const status = Bun.spawnSync(["git", "status", "--porcelain", "--", "src", "scripts"], { cwd: root });
  if (status.exitCode !== 0) {
    console.error("capture-famous-goldens: git status failed; pass --allow-dirty to capture anyway.");
    process.exit(2);
  }
  if (status.stdout.toString().trim() !== "") {
    console.error("capture-famous-goldens: src/ or scripts/ has uncommitted changes, so the goldens would pin code no commit holds. Commit first, or pass --allow-dirty.");
    process.exit(2);
  }
}
for (const base of ["light", "dark"] as const) {
  const dir = resolve(root, "test", "fixtures", GOLDEN_DIRS[base]);
  mkdirSync(dir, { recursive: true });
  const goldens = famousGoldens(base);
  for (const g of goldens) writeFileSync(resolve(dir, goldenFileName(g.pair, g.from)), serializeGolden(g));
  console.log(`wrote ${goldens.length} goldens to ${dir}`);
}
