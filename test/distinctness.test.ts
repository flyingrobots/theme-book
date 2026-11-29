/**
 * Chart distinctness, theme model rule D1 (flyingrobots/theme-book#3): chart colours stay at least
 * OKLab 0.05 apart pairwise, with typical vision and simulated deuteranopia and protanopia
 * (Machado et al. 2009 at full severity, as culori implements it).
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "culori";
import { evaluateAudit, parseCssColorExact, parseTokensFromText } from "../src/audit";
import { buildThemeBook } from "../src/books";
import {
  DISTINCTNESS_FLOOR,
  VISIONS,
  closestDistanceByVision,
  measureDistinctness,
  simulateVision,
  type SrgbColor,
  type Vision,
} from "../src/distinctness";
import type { GeneratorKind, Mood } from "../src/palette";

const ROOT = resolve(import.meta.dir, "..");
const FIXTURE = join(ROOT, "test", "fixtures", "chart-distinctness.css");

function srgb(hex: string): SrgbColor {
  const c = parse(hex);
  if (!c || c.mode !== "rgb") throw new Error(`not an sRGB hex: ${hex}`);
  return { r: c.r, g: c.g, b: c.b };
}

const byte = (c: SrgbColor) => [c.r, c.g, c.b].map((v) => Math.round(v * 255));

function auditFixture(opts: Parameters<typeof evaluateAudit>[1] = {}) {
  return evaluateAudit(parseTokensFromText(readFileSync(FIXTURE, "utf8"), FIXTURE), opts);
}

describe("simulateVision", () => {
  test("deuteranopia and protanopia apply Machado's full-severity matrices to sRGB, clamped and rounded to 8 bits", () => {
    // Oracle: Machado et al. (2009), precomputed matrices at severity 1.0
    // (inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation). A primary maps to one column of the
    // matrix; negative entries clamp to 0, values above 1 clamp to 1, then x255 and round.
    // Deuteranopia columns: (0.367322, 0.280085, -0.011820), (0.860646, 0.672501, 0.042940),
    // (-0.227968, 0.047413, 0.968881). Protanopia: (0.152286, 0.114503, -0.003882),
    // (1.052583, 0.786281, -0.048116), (-0.204868, 0.099216, 1.051998).
    const cases: Array<[Vision, string, number[]]> = [
      ["deuteranopia", "#ff0000", [94, 71, 0]],
      ["deuteranopia", "#00ff00", [219, 171, 11]],
      ["deuteranopia", "#0000ff", [0, 12, 247]],
      ["protanopia", "#ff0000", [39, 29, 0]],
      ["protanopia", "#00ff00", [255, 201, 0]],
      ["protanopia", "#0000ff", [0, 25, 255]],
    ];
    for (const [vision, hex, expected] of cases) {
      expect(byte(simulateVision(srgb(hex), vision)), `${vision} of ${hex}`).toEqual(expected);
    }
  });

  test("typical vision returns the colour unchanged, without rounding", () => {
    const c = { r: 0.123456, g: 0.654321, b: 0.999999 };
    expect(simulateVision(c, "typical")).toEqual(c);
  });

  test("every simulated colour of an sRGB sweep is finite, inside sRGB and on the 8-bit grid", () => {
    let witnesses = 0;
    for (const vision of ["deuteranopia", "protanopia"] as const) {
      for (let r = 0; r <= 10; r++)
        for (let g = 0; g <= 10; g++)
          for (let b = 0; b <= 10; b++) {
            const out = simulateVision({ r: r / 10, g: g / 10, b: b / 10 }, vision);
            for (const v of [out.r, out.g, out.b]) {
              expect(Number.isFinite(v)).toBe(true);
              expect(v).toBeGreaterThanOrEqual(0);
              expect(v).toBeLessThanOrEqual(1);
              expect(Math.abs(v * 255 - Math.round(v * 255))).toBeLessThan(1e-9);
              witnesses++;
            }
          }
    }
    expect(witnesses).toBe(2 * 11 ** 3 * 3);
  });
});

describe("measureDistinctness", () => {
  test("finds exactly the pairs the theme survey counted below 0.05, in all 100 themes and three visions", () => {
    // Oracle: the theme survey's own measurement (docs/talks/theme-survey/extract.ts), recorded in
    // deck-data.json: for each theme its accent colours and the pairs closer than OKLab 0.05.
    const deck = JSON.parse(readFileSync(join(ROOT, "docs", "talks", "theme-survey", "deck-data.json"), "utf8")) as {
      themes: Array<{ name: string; cvd: Record<"normal" | "deutan" | "protan", { colors: string[]; pairs: string[][] }> }>;
    };
    const visionOf = { normal: "typical", deutan: "deuteranopia", protan: "protanopia" } as const;
    let pairs = 0;
    for (const theme of deck.themes) {
      const colors = theme.cvd.normal.colors.map((hex) => ({ token: hex, rgb: srgb(hex) }));
      for (const key of ["normal", "deutan", "protan"] as const) {
        const got = measureDistinctness(colors, visionOf[key]).belowFloor.map((p) => `${p.a}|${p.b}`).sort();
        const want = theme.cvd[key].pairs.map((p) => p.join("|")).sort();
        expect(got, `${theme.name}, ${key}`).toEqual(want);
        pairs += want.length;
      }
    }
    expect(deck.themes.length).toBe(100);
    expect(pairs).toBe(151);
  });

  test("a pair exactly at the floor is distinct, and one just below is not", () => {
    const colors = [
      { token: "a", rgb: srgb("#c0504d") },
      { token: "b", rgb: srgb("#2a7d8e") },
    ];
    const d = measureDistinctness(colors, "typical").closest!.distance;
    expect(measureDistinctness(colors, "typical", d).belowFloor).toEqual([]);
    expect(measureDistinctness(colors, "typical", d + 1e-9).belowFloor.map((p) => [p.a, p.b])).toEqual([["a", "b"]]);
  });

  test("fewer than two colours have no closest pair", () => {
    expect(measureDistinctness([{ token: "a", rgb: srgb("#c0504d") }], "deuteranopia")).toEqual({ closest: undefined, belowFloor: [] });
  });
});

describe("the audit checks chart distinctness", () => {
  test("reports one check per mode and vision, failing where chart-1 and chart-2 merge under deuteranopia", () => {
    const report = auditFixture();
    expect(report.distinctness.floor).toBe(DISTINCTNESS_FLOOR);
    const verdicts = report.distinctness.checks.map((c) => [c.mode, c.vision, c.pass]);
    expect(verdicts).toEqual([
      ["light", "typical", true],
      ["light", "deuteranopia", false],
      ["light", "protanopia", true],
      ["dark", "typical", true],
      ["dark", "deuteranopia", true],
      ["dark", "protanopia", true],
    ]);
    const deut = report.distinctness.checks.find((c) => c.mode === "light" && c.vision === "deuteranopia")!;
    expect(deut.tokens).toEqual(["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"]);
    expect(deut.belowFloor.map((p) => [p.a, p.b])).toEqual([["chart-1", "chart-2"]]);
    expect(deut.closest).toEqual(deut.belowFloor[0]!);
    expect(report.distinctness.failed).toBe(1);
  });

  test("is advisory by default: a failed check leaves the status and exit code alone", () => {
    const report = auditFixture();
    expect(report.distinctness.required).toBe(false);
    expect(report.distinctness.checks.every((c) => !c.required)).toBe(true);
    expect([report.status, report.exitCode]).toEqual(["pass", 0]);
  });

  test("with strictDistinctness a failed check fails the audit", () => {
    const report = auditFixture({ strictDistinctness: true });
    expect(report.distinctness.required).toBe(true);
    expect([report.status, report.exitCode]).toEqual(["fail", 1]);
  });

  test("with strictDistinctness an unverified chart colour makes the audit incomplete", () => {
    // chart-3 is outside sRGB, so it is unverified; --charts-advisory keeps its contrast pair from
    // deciding the status, so only distinctness can.
    const css = readFileSync(FIXTURE, "utf8").replace("--chart-3: #0072b2;", "--chart-3: oklch(0.6 0.4 250);");
    const parsed = parseTokensFromText(css, "unverified.css");
    const lenient = evaluateAudit(parsed, { chartsAdvisory: true });
    expect(lenient.distinctness.checks.find((c) => c.mode === "light")!.unverifiedTokens).toEqual(["chart-3"]);
    expect(lenient.status).toBe("pass");
    const strict = evaluateAudit(parsed, { chartsAdvisory: true, strictDistinctness: true });
    // The light mode still fails deuteranopia, so make it distinct to isolate the unverified colour.
    expect(strict.status).toBe("fail");
    const distinct = css.replace("--chart-2: #63774a;", "--chart-2: #2a7d8e;");
    const incomplete = evaluateAudit(parseTokensFromText(distinct, "unverified.css"), { chartsAdvisory: true, strictDistinctness: true });
    expect(incomplete.distinctness.failed).toBe(0);
    expect([incomplete.status, incomplete.exitCode]).toEqual(["incomplete", 5]);
  });

  test("measures a translucent chart colour as it is composited over the page", () => {
    const css = readFileSync(FIXTURE, "utf8").replace("--chart-5: #5b3a8c;", "--chart-5: rgb(91 58 140 / 0.5);");
    const report = evaluateAudit(parseTokensFromText(css, "alpha.css"));
    const composited = parseCssColorExact("#ad9dc6");
    if (!composited.ok) throw new Error("fixture colour did not parse");
    // Oracle: 50% of (91, 58, 140) over white is (173, 156.5, 197.5), which rounds to #ad9dc6 (OKLab
    // distances move by well under 0.001 for half a level).
    const others = ["#c0504d", "#63774a", "#0072b2", "#cc79a7"].map((hex, i) => ({ token: `chart-${i + 1}`, rgb: srgb(hex) }));
    const expected = measureDistinctness([...others, { token: "chart-5", rgb: composited.rgb }], "typical").closest!;
    const got = report.distinctness.checks.find((c) => c.mode === "light" && c.vision === "typical")!.closest;
    expect([got.a, got.b]).toEqual([expected.a, expected.b]);
    expect(got.distance).toBeCloseTo(expected.distance, 2);
  });
});

describe("chartDiagnostics reports distinctness per vision", () => {
  test("a built theme's diagnostics agree with the audit's closest pairs, in every mood and generator", () => {
    const moods: Mood[] = ["neutral", "muted", "vivid", "editorial", "high-contrast", "corporate", "freak"];
    const generators: GeneratorKind[] = ["oklch", "poline", "rampensau"];
    let witnesses = 0;
    for (const seed of ["#dc2626", "#16a34a", "#000000"]) {
      for (const mood of moods) {
        for (const generator of generators) {
          const built = buildThemeBook({ seeds: [seed], preset: "shadcn", mood, generator });
          const checks = built.audit.distinctness.checks;
          for (const mode of ["light", "dark"] as const) {
            const diag = built.chartDiagnostics[mode].distinctness;
            for (const vision of VISIONS) {
              const check = checks.find((c) => c.mode === mode && c.vision === vision);
              expect(check, `${seed} ${mood} ${generator} ${mode} ${vision} has a check`).toBeDefined();
              expect(Number.isFinite(diag[vision])).toBe(true);
              expect(diag[vision], `${seed} ${mood} ${generator} ${mode} ${vision}`).toBeCloseTo(check!.closest.distance, 2);
              witnesses++;
            }
          }
        }
      }
    }
    expect(witnesses).toBe(3 * 7 * 3 * 2 * 3);
  });

  test("closestDistanceByVision is 0 for fewer than two colours", () => {
    expect(closestDistanceByVision([srgb("#c0504d")])).toEqual({ typical: 0, deuteranopia: 0, protanopia: 0 });
  });
});
