#!/usr/bin/env bun
/**
 * The famous-themes scoreboard: give theme-book one side of a famous theme, compare the side it
 * generates with the official other side. The dark sides are shown twice: built from a light base
 * and from a dark base (`--polarity dark`). Writes an interactive page (three views of the fourth
 * chart) and a static SVG of the "both moves" view for the README.
 * Also writes the README's Tokyo Night comparison as four transparent, text-free images.
 * `bun scripts/benchmark/scoreboard.ts` -> docs/topics/derived-moods/scoreboard.{html,svg} and tokyo-night-{input,ours,official,moves}.svg
 * The rendering is `renderScoreboard()` in `scoreboard-render.ts`; this script only writes it.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderScoreboard } from "./scoreboard-render";

const outDir = resolve(import.meta.dir, "..", "..", "docs", "topics", "derived-moods");
mkdirSync(outDir, { recursive: true });
const files = renderScoreboard();
for (const [name, text] of Object.entries(files)) writeFileSync(resolve(outDir, name), text);
console.log(`wrote ${Object.keys(files).join(", ")} to ${outDir}`);
