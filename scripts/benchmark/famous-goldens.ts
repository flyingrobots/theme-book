/**
 * The famous-theme goldens: every build the scoreboard draws, pinned. For each pair in
 * FAMOUS_THEMES and each side given as input, theme-book builds a theme from that side's colours,
 * as `scoreboard.ts` does, and the golden records every token of both modes and the audit status.
 * `bun scripts/benchmark/capture-famous-goldens.ts` writes them; `test/famous-themes.test.ts`
 * compares them.
 */
/** Which pole a side belongs to (GLOSSARY.md, Polarity). */
export type Polarity = "light" | "dark";

/** The options every scoreboard build uses. */
export const GOLDEN_OPTIONS = { preset: "shadcn", mood: "corporate", generator: "rampensau" } as const;

export interface GoldenToken { hex: string; oklch: string }
export interface FamousGolden {
  pair: string;
  /** The side of the famous pair whose colours were given to theme-book. */
  from: Polarity;
  options: typeof GOLDEN_OPTIONS;
  seeds: string[];
  audit: { status: string; passed: number; failed: number };
  light: Record<string, GoldenToken>;
  dark: Record<string, GoldenToken>;
}

/** The golden's file name under `test/fixtures/famous-themes/`. */
export function goldenFileName(pair: string, from: Polarity): string {
  throw new Error("not implemented");
}

/** Build every pair from each side, in FAMOUS_THEMES order, light side first. */
export function famousGoldens(): FamousGolden[] {
  throw new Error("not implemented");
}

/** The golden's exact bytes on disk. */
export function serializeGolden(golden: FamousGolden): string {
  throw new Error("not implemented");
}
