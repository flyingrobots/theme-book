import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { SURVEY_EXCLUDED, fitAndHoldOut, readSurveyPairs, renderPerDirection, surveyPairs, type CostTable } from "../scripts/benchmark/fit-directions";

// The per-direction fit (flyingrobots/theme-book#48). The report is a golden: it changes only when
// `bun scripts/benchmark/score.ts --per-direction > test/fixtures/per-direction-fit.md` is rerun on
// purpose and its diff read, and the derived-moods page quotes it.

const ROOT = resolve(import.meta.dir, "..");
const GOLDEN = join(ROOT, "test", "fixtures", "per-direction-fit.md");
const PAGE = join(ROOT, "docs", "topics", "derived-moods", "README.md");

/** A cost table from per-pair distances, one row per grid setting, one mark per pair. */
const table = (rows: number[][]): CostTable => ({
  sum: Float64Array.from(rows.flat()),
  n: rows[0]!.map(() => 1),
  pairs: rows[0]!.length,
  size: rows.length,
});

describe("fitting with a pair held out", () => {
  test("each fold fits on the other pairs and is scored on the pair it left out", () => {
    // On all three pairs setting 0 wins (mean 0.367 against 0.433). Without pair 0 or pair 1, setting 1
    // wins (0.4 against 0.5); without pair 2, setting 0 (0.1 against 0.5).
    const t = table([
      [0.1, 0.1, 0.9],
      [0.5, 0.5, 0.3],
    ]);
    const fit = fitAndHoldOut([t], t);
    expect(fit.setting).toBe(0);
    expect(fit.inSample).toBeCloseTo((0.1 + 0.1 + 0.9) / 3, 12);
    expect(fit.folds).toEqual([
      { setting: 1, held: 0.5 },
      { setting: 1, held: 0.5 },
      { setting: 0, held: 0.9 },
    ]);
    expect(fit.leaveOneOut).toBeCloseTo((0.5 + 0.5 + 0.9) / 3, 12);
  });

  test("a fold reports its own setting's score on the pair it held out, not the full fit's", () => {
    // Without pair 0, setting 1 wins (0.2 against 0.45) and scores 0.8 on pair 0.
    const t = table([
      [0.0, 0.4, 0.5],
      [0.8, 0.2, 0.2],
    ]);
    expect(fitAndHoldOut([t], t).folds[0]).toEqual({ setting: 1, held: 0.8 });
  });

  test("a shared fit sums the directions it is fitted on, and is scored on one", () => {
    const a = table([[0.1], [0.3]]);
    const b = table([[0.4], [0.1]]);
    // Summed, setting 1 (0.4) beats setting 0 (0.5); scored on `a` alone it gives 0.3.
    expect(fitAndHoldOut([a, b], a).inSample).toBeCloseTo(0.3, 12);
  });
});

describe("the survey's held-out pairs", () => {
  const theme = (extension: string, polarity: string, marks: Record<string, string | null>) => ({
    extension, polarity, page: polarity === "light" ? "#ffffff" : "#1e1e1e", ink: polarity === "light" ? "#333333" : "#dddddd", marks,
  });

  test("pairs an extension's first light and first dark theme, by role, only where both marks have a hue", () => {
    const pairs = surveyPairs({
      themes: [
        theme("a.b", "light", { keyword: "#0000ff", string: "#777777", function: "#aa0000", type: null }),
        theme("a.b", "dark", { keyword: "#8888ff", string: "#ce9178", function: null, type: "#4ec9b0" }),
        theme("a.b", "dark", { keyword: "#ff0000" }),
        theme("light.only", "light", { keyword: "#0000ff" }),
        theme("enkia.tokyo-night", "light", { keyword: "#0000ff" }),
        theme("enkia.tokyo-night", "dark", { keyword: "#8888ff" }),
      ],
    });
    // The grey string has no hue in light; function and type are missing on one side; the second dark
    // theme is not the first; a lone light theme has no pair; Tokyo Night is one of the seven.
    expect(pairs).toEqual([
      { name: "a.b", light: { page: "#ffffff", ink: "#333333", marks: ["#0000ff"] }, dark: { page: "#1e1e1e", ink: "#dddddd", marks: ["#8888ff"] } },
    ]);
  });

  test("malformed survey data is refused, not read as no pairs", () => {
    expect(() => surveyPairs({})).toThrow("survey data: expected an object with a themes array");
    expect(() => surveyPairs({ themes: [{ extension: "x" }] })).toThrow("survey data: a theme without an extension and a polarity");
  });

  test("the committed survey gives fifteen held-out pairs, none of them a famous pair", () => {
    const pairs = readSurveyPairs();
    expect(pairs.length).toBe(15);
    expect(pairs.filter((p) => p.name in SURVEY_EXCLUDED)).toEqual([]);
    expect(pairs.every((p) => p.light.marks.length === p.dark.marks.length && p.light.marks.length > 0)).toBe(true);
  });
});

describe("the per-direction report", () => {
  const report = (() => { try { return renderPerDirection(); } catch (e) { return `render failed: ${e}`; } })();

  test("regenerating it gives the golden, byte for byte", () => {
    expect(report).toBe(readFileSync(GOLDEN, "utf8"));
  });

  test("every table row of it appears on the derived-moods page, as observed output", () => {
    const page = readFileSync(PAGE, "utf8");
    const rows = report.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| ---"));
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.filter((r) => !page.includes(r))).toEqual([]);
  });
});
