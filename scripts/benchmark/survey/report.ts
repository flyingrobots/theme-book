#!/usr/bin/env bun
/**
 * Measure the committed survey data and summarise it: each dataset's modes as closed systems, and
 * the light-to-dark moves of the two designed pairs (Flexoki's accents, Radix's scale steps).
 *
 *   bun scripts/benchmark/survey/report.ts           prints the summary
 *   bun scripts/benchmark/survey/report.ts --write   rewrites data/summary.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { wcagContrast } from "culori";
import { distribution, measureMode, scaleMoves, summarize, type ModeSample, type Polarity } from "./measure";

const read = (dir: string, name: string): any => JSON.parse(readFileSync(join(dir, name), "utf8"));
const accents = (marks: Record<string, string | null>) => Object.values(marks).filter((m): m is string => !!m);

function byPolarity(samples: ModeSample[]) {
  const out: Record<string, unknown> = {};
  for (const p of ["light", "dark"] as Polarity[]) out[p] = summarize(samples.filter((s) => s.polarity === p).map(measureMode));
  return out;
}

/** Measure every dataset under `dataDir` and summarise it. */
export function buildSummary(dataDir: string) {
  const vscode = read(dataDir, "vscode.json"), base16 = read(dataDir, "base16.json");
  const flexoki = read(dataDir, "flexoki.json"), radix = read(dataDir, "radix.json");
  const flex = (p: Polarity): ModeSample => ({ name: `Flexoki ${p}`, polarity: p, page: flexoki[p].page, ink: flexoki[p].ink, comment: flexoki[p].comment, marks: accents(flexoki[p].marks) });
  const chromatic = Object.keys(radix.light).filter((n) => !radix.grays.includes(n));
  const onStep1 = (mode: "light" | "dark", step: number) => distribution(chromatic.map((n) => wcagContrast(radix[mode][n][step - 1], radix[mode][n][0])));
  return {
    vscode: byPolarity(vscode.themes.map((t: any): ModeSample => ({ name: `${t.theme} (${t.extension})`, polarity: t.polarity, page: t.page, ink: t.ink, comment: t.comment, marks: accents(t.marks) }))),
    base16: byPolarity(base16.schemes.map((s: any): ModeSample => ({ name: s.file, polarity: s.polarity, page: s.page, ink: s.ink, comment: s.comment, marks: accents(s.marks) }))),
    flexoki: {
      light: measureMode(flex("light")),
      dark: measureMode(flex("dark")),
      accentMoves: Object.keys(flexoki.light.marks).filter((k) => flexoki.light.marks[k] && flexoki.dark.marks[k]).map((k) => {
        const m = scaleMoves({ x: [flexoki.light.marks[k]] }, { x: [flexoki.dark.marks[k]] }, [])[0]!;
        return { slot: k, light: flexoki.light.marks[k], dark: flexoki.dark.marks[k], dL: m.dL.median, dC: m.dC.median, dH: m.dH.median };
      }),
    },
    radix: {
      scales: chromatic.length,
      steps: scaleMoves(radix.light, radix.dark, radix.grays),
      contrastOnStep1: {
        step9: { light: onStep1("light", 9), dark: onStep1("dark", 9) },
        step11: { light: onStep1("light", 11), dark: onStep1("dark", 11) },
        step12: { light: onStep1("light", 12), dark: onStep1("dark", 12) },
      },
    },
  };
}

if (import.meta.main) {
  const dir = resolve(import.meta.dir, "data");
  const summary = buildSummary(dir);
  if (process.argv.includes("--write")) writeFileSync(join(dir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  else console.log(JSON.stringify(summary, null, 2));
}
