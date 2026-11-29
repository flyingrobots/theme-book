/**
 * The famous-theme goldens: every build the scoreboard draws, pinned. For each pair in
 * FAMOUS_THEMES and each side given as input, theme-book builds a theme from that side's colours,
 * as `scoreboard.ts` does, and the golden records every token of both modes and the audit status.
 * `bun scripts/benchmark/capture-famous-goldens.ts` writes them; `test/famous-themes.test.ts`
 * compares them.
 */
import { buildThemeBook } from "../../src/books";
import { FAMOUS_THEMES, type Side } from "./famous-themes";

/** Which pole a side belongs to (GLOSSARY.md, Polarity). */
export type Polarity = "light" | "dark";

/** The options every scoreboard build uses. */
export const GOLDEN_OPTIONS = { preset: "shadcn", mood: "corporate", generator: "rampensau" } as const;
/** The options of the dark-based builds: the same, from a dark base. */
export const DARK_BASE_GOLDEN_OPTIONS = { ...GOLDEN_OPTIONS, polarity: "dark" } as const;

/** The directory under `test/fixtures/` that holds the goldens built from each base polarity. */
export const GOLDEN_DIRS: Record<Polarity, string> = { light: "famous-themes", dark: "famous-themes-dark-base" };

export interface GoldenToken { hex: string; oklch: string }
export interface FamousGolden {
  pair: string;
  /** The side of the famous pair whose colours were given to theme-book. */
  from: Polarity;
  options: typeof GOLDEN_OPTIONS | typeof DARK_BASE_GOLDEN_OPTIONS;
  seeds: string[];
  audit: { status: string; passed: number; failed: number };
  light: Record<string, GoldenToken>;
  dark: Record<string, GoldenToken>;
}

/** The golden's file name under `test/fixtures/famous-themes/`. */
export function goldenFileName(pair: string, from: Polarity): string {
  const slug = pair.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug}-from-${from}.json`;
}

/** The seeds the scoreboard gives theme-book for one side: primary, accents, page, ink. */
export function seedsOf(side: Side): string[] {
  return [side.primary, ...side.accents, side.page, side.ink];
}

/** Build every pair from each side, in FAMOUS_THEMES order, light side first, from one base polarity. */
export function famousGoldens(base: Polarity = "light"): FamousGolden[] {
  const options = base === "dark" ? DARK_BASE_GOLDEN_OPTIONS : GOLDEN_OPTIONS;
  return FAMOUS_THEMES.flatMap((pair) =>
    (["light", "dark"] as const).map((from) => {
      const seeds = seedsOf(pair[from]);
      const t = buildThemeBook({ seeds, ...options });
      const tokens = (mode: typeof t.light, keys: string[]) =>
        Object.fromEntries(keys.map((k) => [k, { hex: mode[k]!.hex, oklch: mode[k]!.oklch }]));
      return {
        pair: pair.name,
        from,
        options,
        seeds,
        audit: { status: t.audit.status, passed: t.audit.passed, failed: t.audit.failed },
        light: tokens(t.light, t.lightKeys),
        dark: tokens(t.dark, t.darkKeys),
      };
    }),
  );
}

/** The golden's exact bytes on disk. */
export function serializeGolden(golden: FamousGolden): string {
  return JSON.stringify(golden, null, 2) + "\n";
}
