/**
 * The per-direction fit (flyingrobots/theme-book#48): the accent move and the page rule fitted for each
 * move on its own, light to dark and dark to light, on the seven famous pairs, each fitted score
 * beside its leave-one-out score, and every setting then scored on designed pairs from the theme survey
 * that the fit never saw. `bun scripts/benchmark/score.ts --per-direction` prints the report;
 * `test/fit-directions.test.ts` pins it.
 *
 * Scores are mean OKLab distance to the designers' own colours in the derived mode (lower is better;
 * under 0.02 is indistinguishable, over 0.1 clearly a different colour), as in score.ts.
 *
 * - Accents: L' = (1 - b)(L + s) + b * band and C' = k * C to dark; L' = (1 - b)(L - s) + b * band and
 *   C' = C / k to light; hue kept (`accentMove` in src/derived.ts).
 * - The page: L' = l, C' = kc * C, hue kept, where L, C and the hue are the other mode's ink (the
 *   candidate rule) or the other mode's page (the alternative it is tested against).
 */
import { clampChroma, differenceEuclidean, formatHex } from "culori";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BAND_L, BAND_L_LIGHT, accentMove } from "../../src/derived";
import { parseToOklch } from "../../src/palette";
import { FAMOUS_THEMES } from "./famous-themes";

const dE = differenceEuclidean("oklab");

/** One mode of a pair: its page, its ink, and its marks, aligned by position with the other mode's. */
export interface ModeColors { page: string; ink: string; marks: string[] }
export interface PairColors { name: string; light: ModeColors; dark: ModeColors }
/** The mode a move derives: toward dark is the light-to-dark move, toward light the dark-to-light move. */
export type Toward = "dark" | "light";
export const MOVES: Toward[] = ["dark", "light"];

const from = (p: PairColors, d: Toward) => (d === "dark" ? p.light : p.dark);
const to = (p: PairColors, d: Toward) => (d === "dark" ? p.dark : p.light);

/** The seven famous pairs: the primary and the five accents are the marks. */
export function famousPairs(): PairColors[] {
  const mode = (s: (typeof FAMOUS_THEMES)[number]["light"]): ModeColors => ({ page: s.page, ink: s.ink, marks: [s.primary, ...s.accents] });
  return FAMOUS_THEMES.map((t) => ({ name: t.name, light: mode(t.light), dark: mode(t.dark) }));
}

/**
 * Survey extensions left out of the held-out set, and why: four are families among the seven famous
 * pairs, so they are not held out; in two, the first light and first dark theme are different themes.
 */
export const SURVEY_EXCLUDED: Record<string, string> = {
  "GitHub.github-vscode-theme": "one of the seven famous pairs",
  "enkia.tokyo-night": "one of the seven famous pairs",
  "Catppuccin.catppuccin-vsc": "one of the seven famous pairs",
  "jdinhlife.gruvbox": "one of the seven famous pairs",
  "BeardedBear.beardedtheme": "its light and dark themes are different themes (Solarized Light, Monokai Metallian)",
  "unthrottled.doki-theme": "its light and dark themes are different characters (Mai, Zero Two)",
};
/** The survey's syntax roles, in the order their marks are paired. */
const SURVEY_ROLES = ["keyword", "string", "function", "type", "number", "constant", "tag", "attribute"] as const;
/** A mark is paired only when it has a hue in both modes, as an accent must (OKLCH C 0.04 or more, as src/derived.ts reads accents). */
const HUED = 0.04;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const hexOrNull = (v: unknown): string | null => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);

/**
 * The held-out pairs: every Marketplace extension in the survey that contributes both a light and a dark
 * theme, less SURVEY_EXCLUDED. Each hued syntax role present in both modes is a mark.
 */
export function surveyPairs(data: unknown): PairColors[] {
  if (!isRecord(data) || !Array.isArray(data.themes)) throw new Error("survey data: expected an object with a themes array");
  const byExtension = new Map<string, Partial<Record<"light" | "dark", Record<string, unknown>>>>();
  for (const t of data.themes) {
    if (!isRecord(t) || typeof t.extension !== "string" || (t.polarity !== "light" && t.polarity !== "dark")) {
      throw new Error("survey data: a theme without an extension and a polarity");
    }
    const entry = byExtension.get(t.extension) ?? {};
    entry[t.polarity] ??= t;
    byExtension.set(t.extension, entry);
  }
  const pairs: PairColors[] = [];
  for (const [extension, { light, dark }] of byExtension) {
    if (!light || !dark || extension in SURVEY_EXCLUDED) continue;
    const marksOf = (t: Record<string, unknown>) => (isRecord(t.marks) ? t.marks : {});
    const lm: string[] = [], dm: string[] = [];
    for (const role of SURVEY_ROLES) {
      const l = hexOrNull(marksOf(light)[role]), d = hexOrNull(marksOf(dark)[role]);
      if (l && d && parseToOklch(l).c >= HUED && parseToOklch(d).c >= HUED) { lm.push(l); dm.push(d); }
    }
    const lp = hexOrNull(light.page), li = hexOrNull(light.ink), dp = hexOrNull(dark.page), di = hexOrNull(dark.ink);
    if (!lp || !li || !dp || !di) throw new Error(`survey data: ${extension} lacks a page or an ink`);
    pairs.push({ name: extension, light: { page: lp, ink: li, marks: lm }, dark: { page: dp, ink: di, marks: dm } });
  }
  return pairs;
}

/** The survey's committed Marketplace data. */
export function readSurveyPairs(): PairColors[] {
  return surveyPairs(JSON.parse(readFileSync(join(import.meta.dir, "survey", "data", "vscode.json"), "utf8")));
}

// --- Grids. Integer steps, so every setting prints exactly and the search order is fixed. ---

export interface AccentSetting { s: number; b: number; k: number; band: number }
export interface PageSetting { l: number; kc: number }
const steps = (lo: number, step: number, n: number) => Array.from({ length: n }, (_, i) => Number((lo + i * step).toFixed(4)));

/** The accent grid: score.ts's (s, b, k) grid, with the band either fixed at the shipped value or fitted. */
export function accentGrid(d: Toward, bandFitted: boolean): AccentSetting[] {
  const fixed = d === "dark" ? BAND_L : BAND_L_LIGHT;
  const bands = bandFitted ? (d === "dark" ? steps(0.66, 0.02, 16) : steps(0.4, 0.02, 16)) : [fixed];
  const out: AccentSetting[] = [];
  for (const s of steps(0, 0.02, 16)) for (const b of steps(0, 0.1, 11)) for (const k of steps(0.6, 0.05, 15)) for (const band of bands) out.push({ s, b, k, band });
  return out;
}

/** The page grid: a lightness in the target mode's range, and a chroma factor. */
export function pageGrid(d: Toward): PageSetting[] {
  const ls = d === "dark" ? steps(0.1, 0.01, 31) : steps(0.85, 0.005, 31);
  const out: PageSetting[] = [];
  for (const l of ls) for (const kc of steps(0, 0.1, 21)) out.push({ l, kc });
  return out;
}

// --- Moves. ---

export const moveAccent = (hex: string, g: AccentSetting, d: Toward) => accentMove(hex, g, d === "dark", g.band);
export type PageSource = "ink" | "page";
export function movePage(p: PairColors, g: PageSetting, d: Toward, source: PageSource): string {
  const c = parseToOklch(source === "ink" ? from(p, d).ink : from(p, d).page);
  return formatHex(clampChroma({ mode: "oklch", l: g.l, c: g.kc * c.c, h: c.h ?? 0 }, "oklch"))!;
}

// --- Fitting. A cost table holds, for each grid setting and each pair, the summed distance and the count. ---

export interface CostTable { sum: Float64Array; n: number[]; pairs: number; size: number }

export function costTable<G>(pairs: PairColors[], grid: G[], miss: (p: PairColors, g: G) => number[]): CostTable {
  const sum = new Float64Array(grid.length * pairs.length);
  const n = pairs.map((p) => miss(p, grid[0]!).length);
  grid.forEach((g, gi) => pairs.forEach((p, pi) => { sum[gi * pairs.length + pi] = miss(p, g).reduce((a, x) => a + x, 0); }));
  return { sum, n, pairs: pairs.length, size: grid.length };
}
export const accentCosts = (pairs: PairColors[], grid: AccentSetting[], d: Toward) =>
  costTable(pairs, grid, (p, g) => from(p, d).marks.map((h, i) => dE(moveAccent(h, g, d), to(p, d).marks[i]!)));
export const pageCosts = (pairs: PairColors[], grid: PageSetting[], d: Toward, source: PageSource) =>
  costTable(pairs, grid, (p, g) => [dE(movePage(p, g, d, source), to(p, d).page)]);

/** Mean distance of one grid setting over some pairs, pooled over their marks. */
export function scoreAt(t: CostTable, gi: number, include: number[]): number {
  let s = 0, n = 0;
  for (const pi of include) { s += t.sum[gi * t.pairs + pi]!; n += t.n[pi]!; }
  return n ? s / n : NaN;
}
/** The grid setting with the least summed mean over the tables (one per move it is fitted on); the first on a tie. */
export function bestAt(tables: CostTable[], include: number[]): number {
  let best = 0, bestCost = Infinity;
  for (let gi = 0; gi < tables[0]!.size; gi++) {
    const cost = tables.reduce((a, t) => a + scoreAt(t, gi, include), 0);
    if (cost < bestCost - 1e-12) { best = gi; bestCost = cost; }
  }
  return best;
}

export interface Fitted {
  /** The setting fitted on every pair. */
  setting: number;
  /** Its mean distance over every pair, in the move scored. */
  inSample: number;
  /** For each pair in turn: the setting fitted on the others, and its score on the pair left out. */
  folds: { setting: number; held: number }[];
  /** Mean of the folds' held-out scores. */
  leaveOneOut: number;
}

/** Fit on `fitOn` (summed), score on `scoreOn`; then the same with each pair held out in turn. */
export function fitAndHoldOut(fitOn: CostTable[], scoreOn: CostTable): Fitted {
  const all = Array.from({ length: scoreOn.pairs }, (_, i) => i);
  const setting = bestAt(fitOn, all);
  const folds = all.map((held) => {
    const g = bestAt(fitOn, all.filter((i) => i !== held));
    return { setting: g, held: scoreAt(scoreOn, g, [held]) };
  });
  return { setting, inSample: scoreAt(scoreOn, setting, all), folds, leaveOneOut: folds.reduce((a, f) => a + f.held, 0) / folds.length };
}

/** Mean distance of a fixed method over pairs, pooled over marks. */
export function methodScore(pairs: PairColors[], d: Toward, move: (hex: string) => string): number {
  let s = 0, n = 0;
  for (const p of pairs) from(p, d).marks.forEach((h, i) => { s += dE(move(h), to(p, d).marks[i]!); n++; });
  return s / n;
}
export function pageScore(pairs: PairColors[], d: Toward, page: (p: PairColors) => string): number {
  return pairs.reduce((a, p) => a + dE(page(p), to(p, d).page), 0) / pairs.length;
}

// --- The report. ---

const arrow = (d: Toward) => (d === "dark" ? "Light to dark" : "Dark to light");
const f3 = (x: number) => x.toFixed(3);
const f2 = (x: number) => x.toFixed(2);
const range = (xs: number[]) => {
  const lo = Math.min(...xs), hi = Math.max(...xs);
  return lo === hi ? f2(lo) : `${f2(lo)}–${f2(hi)}`;
};

/** The per-direction report, as Markdown. Deterministic: the same data gives the same bytes. */
export function renderPerDirection(famous: PairColors[] = famousPairs(), survey: PairColors[] = readSurveyPairs()): string {
  const out: string[] = [];
  const line = (s = "") => out.push(s);

  // Accents.
  line("Accent move, fitted on the seven famous pairs; held out: the survey pairs (OKLab, lower is better).");
  line();
  line("| Move | Fit | s | b | k | band | Fitted on seven | Leave-one-out | Survey pairs | Folds: s, b, k, band |");
  line("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  const grids = { fixed: { dark: accentGrid("dark", false), light: accentGrid("light", false) }, fitted: { dark: accentGrid("dark", true), light: accentGrid("light", true) } };
  const famousFixed: Record<Toward, CostTable> = { dark: accentCosts(famous, grids.fixed.dark, "dark"), light: accentCosts(famous, grids.fixed.light, "light") };
  const famousFitted: Record<Toward, CostTable> = { dark: accentCosts(famous, grids.fitted.dark, "dark"), light: accentCosts(famous, grids.fitted.light, "light") };
  const accentRow = (d: Toward, label: string, grid: AccentSetting[], fit: Fitted) => {
    const g = grid[fit.setting]!;
    const folds = fit.folds.map((x) => grid[x.setting]!);
    const survey1 = methodScore(survey, d, (h) => moveAccent(h, g, d));
    line(`| ${arrow(d)} | ${label} | ${f2(g.s)} | ${f2(g.b)} | ${f2(g.k)} | ${f2(g.band)} | ${f3(fit.inSample)} | ${f3(fit.leaveOneOut)} | ${f3(survey1)} | ${range(folds.map((x) => x.s))}, ${range(folds.map((x) => x.b))}, ${range(folds.map((x) => x.k))}, ${range(folds.map((x) => x.band))} |`);
  };
  const other = (d: Toward): Toward => (d === "dark" ? "light" : "dark");
  for (const d of MOVES) {
    accentRow(d, "own, band fixed", grids.fixed[d], fitAndHoldOut([famousFixed[d]], famousFixed[d]));
    accentRow(d, "own, band fitted", grids.fitted[d], fitAndHoldOut([famousFitted[d]], famousFitted[d]));
    accentRow(d, "shared by both moves, band fixed", grids.fixed[d], fitAndHoldOut([famousFixed.dark, famousFixed.light], famousFixed[d]));
    accentRow(d, "the other move's own, band fixed", grids.fixed[d], fitAndHoldOut([famousFixed[other(d)]], famousFixed[d]));
  }
  line();
  line("Accent references, nothing fitted (OKLab):");
  line();
  line("| Move | Method | Seven famous pairs | Survey pairs |");
  line("| --- | --- | --- | --- |");
  for (const d of MOVES) {
    const refs: [string, (h: string) => string][] = [
      ["share the accents unchanged", (h) => h],
      ["shipped `corporate` (0.12, 0.60, 0.85), set from all seven earlier", (h) => accentMove(h, { s: 0.12, b: 0.6, k: 0.85 }, d === "dark")],
    ];
    for (const [name, m] of refs) line(`| ${arrow(d)} | ${name} | ${f3(methodScore(famous, d, m))} | ${f3(methodScore(survey, d, m))} |`);
  }

  // The page.
  line();
  line("The page, fitted on the seven famous pairs; held out: the survey pairs (OKLab).");
  line();
  line("| Move | Hue and chroma from | l | kc | Fitted on seven | Leave-one-out | Survey pairs | Folds: l, kc |");
  line("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const d of MOVES) {
    const grid = pageGrid(d);
    for (const source of ["ink", "page"] as const) {
      const t = pageCosts(famous, grid, d, source);
      const fit = fitAndHoldOut([t], t);
      const g = grid[fit.setting]!;
      const folds = fit.folds.map((x) => grid[x.setting]!);
      const survey1 = pageScore(survey, d, (p) => movePage(p, g, d, source));
      line(`| ${arrow(d)} | the other mode's ${source} | ${f2(g.l)} | ${f2(g.kc)} | ${f3(fit.inSample)} | ${f3(fit.leaveOneOut)} | ${f3(survey1)} | ${range(folds.map((x) => x.l))}, ${range(folds.map((x) => x.kc))} |`);
    }
  }
  line();
  line("Page reference, nothing fitted: OKLCH lightness inversion of the other mode's page (OKLab).");
  line();
  line("| Move | Seven famous pairs | Survey pairs |");
  line("| --- | --- | --- |");
  const invert = (d: Toward) => (p: PairColors) => {
    const c = parseToOklch(from(p, d).page);
    return formatHex(clampChroma({ mode: "oklch", l: 1 - c.l, c: c.c, h: c.h ?? 0 }, "oklch"))!;
  };
  for (const d of MOVES) line(`| ${arrow(d)} | ${f3(pageScore(famous, d, invert(d)))} | ${f3(pageScore(survey, d, invert(d)))} |`);
  line();
  line(`Survey pairs: ${survey.length} (${survey.reduce((a, p) => a + p.light.marks.length, 0)} paired marks); left out: ${Object.keys(SURVEY_EXCLUDED).length}.`);
  return out.join("\n") + "\n";
}
