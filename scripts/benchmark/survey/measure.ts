/**
 * Measure a theme's mode as a closed system: its page, ink, comment and accent marks, with no
 * reference to the other mode. Pure. Numbers are rounded to 4 decimals so a summary reproduces
 * byte for byte on any platform.
 */
export type Polarity = "light" | "dark";

export interface ModeSample {
  name: string;
  polarity: Polarity;
  page: string;
  ink: string;
  comment: string | null;
  /** The accent colours, in any order; duplicates and colours equal to the page or ink are dropped. */
  marks: string[];
}

export interface ModeMeasure {
  name: string;
  polarity: Polarity;
  pageL: number;
  pageC: number;
  inkL: number;
  inkOnPage: number;
  marks: number;
  markL: number | null;
  markLSpread: number | null;
  markC: number | null;
  weakestMarkOnPage: number | null;
  strongestMarkOnPage: number | null;
  closestHueGap: number | null;
  inkPageHueGap: number | null;
  commentOnPage: number | null;
}

export interface Distribution { n: number; min: number; p25: number; median: number; p75: number; max: number }
export interface RuleCount { rule: string; holds: number; of: number }
export interface ModeSummary { themes: number; distributions: Record<string, Distribution | null>; rules: RuleCount[] }

export function measureMode(sample: ModeSample): ModeMeasure {
  throw new Error("not implemented");
}

export function summarize(measures: readonly ModeMeasure[]): ModeSummary {
  throw new Error("not implemented");
}

export interface StepMove { step: number; dL: Distribution; dC: Distribution; dH: Distribution; identical: number; of: number }

/** How each step of paired light and dark scales moves from light to dark, across chromatic scales. */
export function scaleMoves(light: Record<string, string[]>, dark: Record<string, string[]>, skip: readonly string[]): StepMove[] {
  throw new Error("not implemented");
}
