import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { FAMOUS_THEMES } from "../scripts/benchmark/famous-themes";
import { GOLDEN_OPTIONS, famousGoldens, goldenFileName, serializeGolden, type Polarity } from "../scripts/benchmark/famous-goldens";
import { renderScoreboard } from "../scripts/benchmark/scoreboard-render";

// The famous-theme scoreboard's builds, pinned (flyingrobots/theme-book#43). A golden changes only
// when `bun scripts/benchmark/capture-famous-goldens.ts` is rerun on purpose and its diff reviewed.

const ROOT = resolve(import.meta.dir, "..");
const GOLDENS = join(ROOT, "test", "fixtures", "famous-themes");
const SCOREBOARD = join(ROOT, "docs", "topics", "derived-moods");
const SIDES: Polarity[] = ["light", "dark"];
const EXPECTED = FAMOUS_THEMES.flatMap((p) => SIDES.map((from) => ({ pair: p.name, from })));

describe("famous-theme goldens", () => {
  test("there is exactly one golden for each pair and each side given as input", () => {
    const names = EXPECTED.map(({ pair, from }) => goldenFileName(pair, from)).sort();
    expect(names.length).toBe(14);
    expect(new Set(names).size).toBe(14);
    expect(existsSync(GOLDENS) ? readdirSync(GOLDENS).filter((f) => f.endsWith(".json")).sort() : []).toEqual(names);
  });

  test("each golden names its pair, the side it was built from and the build options", () => {
    for (const { pair, from } of EXPECTED) {
      const golden = JSON.parse(readFileSync(join(GOLDENS, goldenFileName(pair, from)), "utf8"));
      expect({ pair: golden.pair, from: golden.from, options: golden.options }).toEqual({ pair, from, options: GOLDEN_OPTIONS });
    }
  });

  const built = (() => { try { return famousGoldens(); } catch { return undefined; } })();

  test("rebuilding gives fourteen builds, one per pair and side, in order", () => {
    expect(built?.map(({ pair, from }) => ({ pair, from }))).toEqual(EXPECTED);
  });

  for (const { pair, from } of EXPECTED) {
    test(`${pair}, built from its ${from} side, equals its golden byte for byte`, () => {
      const file = join(GOLDENS, goldenFileName(pair, from));
      const golden = built?.find((g) => g.pair === pair && g.from === from);
      expect(golden).toBeDefined();
      // Parsed first, for a readable diff of the colour that moved; then the exact bytes.
      expect(golden).toEqual(JSON.parse(readFileSync(file, "utf8")));
      expect(serializeGolden(golden!)).toBe(readFileSync(file, "utf8"));
    });
  }

  test("every golden token carries a 6-digit hex and an OKLCH string, in both modes", () => {
    let witnesses = 0;
    for (const g of built ?? []) {
      for (const mode of [g.light, g.dark]) {
        for (const t of Object.values(mode)) {
          expect(t.hex).toMatch(/^#[0-9a-f]{6}$/);
          expect(t.oklch).toMatch(/^oklch\(/);
          witnesses++;
        }
      }
    }
    expect(witnesses).toBeGreaterThan(14 * 2 * 20);
  });
});

describe("famous-theme scoreboard", () => {
  test("regenerating it writes the committed files, byte for byte", () => {
    const files = renderScoreboard();
    expect(Object.keys(files)).toContain("scoreboard.svg");
    for (const [name, text] of Object.entries(files)) {
      expect({ name, text }).toEqual({ name, text: readFileSync(join(SCOREBOARD, name), "utf8") });
    }
  });
});
