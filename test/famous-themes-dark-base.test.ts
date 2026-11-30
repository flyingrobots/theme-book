import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { FAMOUS_THEMES } from "../scripts/benchmark/famous-themes";
import {
  DARK_BASE_GOLDEN_OPTIONS,
  GOLDEN_DIRS,
  famousGoldens,
  goldenFileName,
  serializeGolden,
  type Polarity,
} from "../scripts/benchmark/famous-goldens";
import { renderScoreboard } from "../scripts/benchmark/scoreboard-render";

// The famous-theme builds from a dark base (`--polarity dark`, flyingrobots/theme-book#50), pinned
// beside the light-based ones of flyingrobots/theme-book#43. Change detection: a golden changes only
// when `bun scripts/benchmark/capture-famous-goldens.ts` is rerun on purpose and its diff reviewed.

const ROOT = resolve(import.meta.dir, "..");
const GOLDENS = join(ROOT, "test", "fixtures", GOLDEN_DIRS.dark);
const SIDES: Polarity[] = ["light", "dark"];
const EXPECTED = FAMOUS_THEMES.flatMap((p) => SIDES.map((from) => ({ pair: p.name, from })));

describe("famous-theme goldens, dark base", () => {
  test("there are fourteen, one for each pair and each side given as input", () => {
    const names = EXPECTED.map(({ pair, from }) => goldenFileName(pair, from)).sort();
    expect(names.length).toBe(14);
    expect(existsSync(GOLDENS) ? readdirSync(GOLDENS).filter((f) => f.endsWith(".json")).sort() : []).toEqual(names);
  });

  test("each records the dark base polarity in its build options", () => {
    for (const { pair, from } of EXPECTED) {
      const file = join(GOLDENS, goldenFileName(pair, from));
      const golden = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
      expect({ pair, from, options: golden?.options }).toEqual({ pair, from, options: DARK_BASE_GOLDEN_OPTIONS });
    }
  });

  const built = (() => { try { return famousGoldens("dark"); } catch { return undefined; } })();

  for (const { pair, from } of EXPECTED) {
    test(`${pair}, built from its ${from} side on a dark base, equals its golden byte for byte`, () => {
      const file = join(GOLDENS, goldenFileName(pair, from));
      const golden = built?.find((g) => g.pair === pair && g.from === from);
      expect(golden).toBeDefined();
      expect(existsSync(file)).toBe(true);
      expect(golden).toEqual(JSON.parse(readFileSync(file, "utf8")));
      expect(serializeGolden(golden!)).toBe(readFileSync(file, "utf8"));
    });
  }

  test("every dark-based build passes the WCAG AA audit in both modes", () => {
    // Oracle: the audit (src/audit.ts), never the eye. Contrast is a floor in each mode.
    const verdicts = (built ?? []).map((g) => ({ pair: g.pair, from: g.from, status: g.audit.status, failed: g.audit.failed }));
    expect(verdicts.length).toBe(14);
    expect(verdicts.filter((v) => v.status !== "pass")).toEqual([]);
  });
});

describe("famous-theme scoreboard, dark base", () => {
  test("it has rows built from a dark base", () => {
    const svg = renderScoreboard()["scoreboard.svg"] ?? "";
    expect(svg).toContain("Official dark → our light (built from a dark base, --polarity dark) → official light");
  });
});
