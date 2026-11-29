// `theme --polarity dark`: a theme built from a dark base (flyingrobots/theme-book#50, ADR 0002).
// The dark mode is solved from the seeds and the light mode derived from it; contrast stays a floor
// in each mode. The settings are flyingrobots/theme-book#48's (docs/topics/derived-moods, "Each move
// fitted on its own"): shipped `corporate` run backwards, and the light page at OKLCH L 0.96.
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { wcagRatioExactCss as wcagRatio } from "../src/audit";
import { buildThemeBook, type Polarity } from "../src/books";
import { DERIVED_SETTINGS, accentMove } from "../src/derived";
import { gamutSafeOklch, parseToOklch, toSafeHex } from "../src/palette";
import { FAMOUS_THEMES } from "../scripts/benchmark/famous-themes";
import { seedsOf } from "../scripts/benchmark/famous-goldens";

const CLI = resolve(import.meta.dir, "..", "bin", "theme-book");
// The CLI runs here, so its receipts land outside the repository.
const dir = mkdtempSync(join(tmpdir(), "theme-book-polarity-"));
const TOKYO = FAMOUS_THEMES.find((p) => p.name === "Tokyo")!;

const derived = (seeds: string[], polarity?: Polarity, mood: "corporate" | "freak" = "corporate") =>
  buildThemeBook({ seeds, preset: "shadcn", mood, generator: "oklch", ...(polarity ? { polarity } : {}) });
const hueGap = (a = 0, b = 0) => Math.abs(((a - b + 540) % 360) - 180);

/** The derived moods' floor for a fill on a mode's pages: 3:1 on each page, and black or white text at 4.5:1. */
const clearsFill = (fill: string, pages: string[]) =>
  pages.every((p) => wcagRatio(fill, p) >= 3) && Math.max(wcagRatio("#000000", fill), wcagRatio("#ffffff", fill)) >= 4.5;

const theme = (...args: string[]) => Bun.spawnSync([CLI, "theme", ...args], { cwd: dir });
/** The text a successful `theme` run carried on its result line. */
const resultText = (r: { stdout: Buffer }): string => {
  const line = r.stdout.toString().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { _schema: { id: string }; text?: string })
    .find((l) => l._schema.id === "theme-book.theme.result");
  return line?.text ?? "";
};
const problem = (r: { stderr: Buffer }): string =>
  r.stderr.toString().split("\n").filter(Boolean).map((l) => String((JSON.parse(l) as { problem?: string }).problem ?? "")).join("\n");

describe("the recipe records the base polarity", () => {
  test("a dark-based theme's recipe says polarity dark, and its command passes --polarity dark", () => {
    const { recipe } = derived(seedsOf(TOKYO.dark), "dark");
    expect({ polarity: recipe.polarity, command: recipe.command }).toEqual({ polarity: "dark", command: expect.stringContaining(" --polarity dark") });
  });

  test("a light-based theme's recipe says polarity light, and its command is the one 0.5.0 wrote", () => {
    const { recipe } = derived(seedsOf(TOKYO.light));
    // Oracle: a light-based run's command is unchanged, so every committed CSS header still replays.
    expect({ polarity: recipe.polarity, command: recipe.command }).toEqual({ polarity: "light", command: expect.not.stringContaining("--polarity") });
  });

  test("replaying a dark-based recipe's command builds the same theme", () => {
    const first = theme(...seedsOf(TOKYO.dark).flatMap((s) => ["--seed", s]), "--preset", "shadcn", "--mood", "corporate", "--polarity", "dark", "--format", "json");
    expect(first.exitCode).toBe(0);
    const text = resultText(first);
    const recipe = (JSON.parse(text) as { recipe: { polarity: string; command: string } }).recipe;
    expect(recipe.polarity).toBe("dark");
    const replay = Bun.spawnSync(["sh", "-c", `${recipe.command.replace(/^theme-book /, `${JSON.stringify(CLI)} `)} --format json`], { cwd: dir });
    expect(replay.exitCode).toBe(0);
    expect(resultText(replay)).toBe(text);
  }, 30_000); // two CLI runs

  test("--polarity light is the default: a run without the flag builds the same theme", () => {
    const args = ["--seed", "#0f766e", "--preset", "shadcn", "--mood", "corporate"];
    const named = theme(...args, "--polarity", "light");
    expect(named.exitCode).toBe(0);
    expect(resultText(named)).toBe(resultText(theme(...args)));
  }, 30_000); // two CLI runs

  test("--polarity takes light or dark, and anything else is a usage error (exit 3)", () => {
    const refused = theme("--seed", "#0f766e", "--polarity", "sepia");
    expect([refused.exitCode, problem(refused)]).toEqual([3, expect.stringMatching(/invalid --polarity "sepia" \(expected light or dark\)/)]);
  });
});

describe("derived moods from a dark base", () => {
  test("the dark mode is solved from the seeds: the dark page and primary are the dark side's own", () => {
    const t = derived(seedsOf(TOKYO.dark), "dark");
    // Oracle: Tokyo Night's published page and primary (scripts/benchmark/famous-themes.ts), which
    // already clear the dark floors, so solving the dark mode from them keeps them.
    expect({ page: t.dark.background!.hex, primary: t.dark.primary!.hex }).toEqual({ page: TOKYO.dark.page, primary: TOKYO.dark.primary });
  });

  test("the derived light page sits at OKLCH L 0.96, barely tinted, for every famous dark side", () => {
    // Oracle: flyingrobots/theme-book#48, Table 8: the dark-to-light page lands at L 0.96.
    const pages = FAMOUS_THEMES.map((p) => {
      const c = parseToOklch(derived(seedsOf(p.dark), "dark").light.background!.hex);
      return { pair: p.name, l: Number(c.l.toFixed(2)), tinted: c.c <= 0.01 };
    });
    expect(pages).toEqual(FAMOUS_THEMES.map((p) => ({ pair: p.name, l: 0.96, tinted: true })));
  });

  test("the light primary is the dark one moved by corporate run backwards, darkened only as far as the light floor needs", () => {
    const t = derived(seedsOf(TOKYO.dark), "dark");
    const pages = [t.light.background!.hex, t.light.card!.hex, t.light.sidebar!.hex];
    const dark = parseToOklch(t.dark.primary!.hex);
    // Oracle: flyingrobots/theme-book#48's setting, shipped corporate toward BAND_L_LIGHT (accentMove backwards).
    const moved = parseToOklch(accentMove(t.dark.primary!.hex, DERIVED_SETTINGS.corporate, false));
    const light = parseToOklch(t.light.primary!.hex);
    const lighter = toSafeHex(gamutSafeOklch(light.l + 0.02, light.c, light.h ?? 0));
    expect({
      hueKept: hueGap(light.h, dark.h) <= 3,
      notLighterThanTheMove: light.l <= moved.l + 0.002,
      clearsTheFloor: clearsFill(t.light.primary!.hex, pages),
      lighterFails: clearsFill(lighter, pages),
    }).toEqual({ hueKept: true, notLighterThanTheMove: true, clearsTheFloor: true, lighterFails: false });
  });

  test("freak on a dark base keeps a fill that clears both floors the same in both modes", () => {
    // #3b82f6 clears 3:1 on both pages and holds black text; freak's move is the identity (s 0, b 0, k 1).
    const t = derived(["#3b82f6", "#1a1b26"], "dark", "freak");
    expect({ dark: t.dark.primary!.hex, light: t.light.primary!.hex }).toEqual({ dark: "#3b82f6", light: "#3b82f6" });
  });

  test("a dark palette whose primary is near white gets a light primary of its hue, darkened to clear the light floor", () => {
    const t = derived(["#d8e0ff", "#1a1b26"], "dark");
    const pages = [t.light.background!.hex, t.light.card!.hex, t.light.sidebar!.hex];
    const light = parseToOklch(t.light.primary!.hex);
    expect({
      audit: t.audit.status,
      hueKept: hueGap(light.h, parseToOklch("#d8e0ff").h) <= 5,
      clearsTheFloor: clearsFill(t.light.primary!.hex, pages),
    }).toEqual({ audit: "pass", hueKept: true, clearsTheFloor: true });
  });

  test("a light base is unchanged by the new code: no polarity and polarity light build the same theme", () => {
    const seeds = seedsOf(TOKYO.light);
    expect(derived(seeds, "light").light).toEqual(derived(seeds).light);
    expect(derived(seeds, "light").dark).toEqual(derived(seeds).dark);
  });
});

describe("classic moods from a dark base", () => {
  const classic = (polarity: Polarity) =>
    buildThemeBook({ seeds: ["#0f766e"], preset: "shadcn", mood: "neutral", generator: "oklch", polarity }).book;

  test("with a dark base, the light scope extends the dark one", () => {
    const book = classic("dark");
    expect({ light: book.getScope("light")?.extendsScope, dark: book.getScope("dark")?.extendsScope }).toEqual({ light: "dark", dark: undefined });
  });

  test("with a light base, the dark scope extends the light one, as before", () => {
    const book = classic("light");
    expect({ light: book.getScope("light")?.extendsScope, dark: book.getScope("dark")?.extendsScope }).toEqual({ light: undefined, dark: "light" });
  });
});
