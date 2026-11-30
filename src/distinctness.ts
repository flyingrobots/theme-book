/**
 * Distinctness: how far apart the colours of a set must stay to be told apart, with typical colour
 * vision and with a colour-vision deficiency (GLOSSARY.md). This module measures it for theme
 * model rule D1 (docs/topics/theme-model/README.md, Table 5): chart colours stay at least OKLab
 * 0.05 apart pairwise, with typical vision and simulated deuteranopia and protanopia.
 *
 * The simulation is Machado et al. (2009) at full severity, as culori implements it
 * (`filterDeficiencyDeuter(1)`, `filterDeficiencyProt(1)`), with the simulated colour clamped to
 * sRGB and rounded to 8 bits per channel: exactly what the theme survey measured
 * (docs/talks/theme-survey/extract.ts), so the audit finds the pairs the survey counted.
 */
import { converter, filterDeficiencyDeuter, filterDeficiencyProt, filterDeficiencyTrit } from "culori";

/** The visions rule D1 is checked under. Tritanopia is not one: the theme model does not declare it. */
export type Vision = "typical" | "deuteranopia" | "protanopia";

export const VISIONS: readonly Vision[] = ["typical", "deuteranopia", "protanopia"];

/**
 * Every vision theme-book can simulate: rule D1's, plus tritanopia, which a built theme's chart
 * diagnostics report as a measure only (Machado et al. 2009, `filterDeficiencyTrit(1)`).
 */
export type SimulatedVision = Vision | "tritanopia";

export const SIMULATED_VISIONS: readonly SimulatedVision[] = [...VISIONS, "tritanopia"];

/** Rule D1's floor: two chart colours closer than this in OKLab read as one. */
export const DISTINCTNESS_FLOOR = 0.05;

export const DISTINCTNESS_SIMULATION =
  "Machado et al. (2009) at full severity, as culori computes it (filterDeficiencyDeuter(1), filterDeficiencyProt(1)), clamped to sRGB and rounded to 8 bits per channel";

/** A gamma-encoded sRGB colour, each channel in [0, 1]. */
export interface SrgbColor {
  r: number;
  g: number;
  b: number;
}

/** Two named colours and their OKLab distance under one vision. */
export interface DistinctPair {
  a: string;
  b: string;
  distance: number;
}

export interface DistinctnessMeasure {
  /** The closest pair; undefined when fewer than two colours are given. */
  closest: DistinctPair | undefined;
  /** Every pair closer than the floor, in input order. */
  belowFloor: DistinctPair[];
}

const toOklab = converter("oklab");
const deuteranopia = filterDeficiencyDeuter(1);
const protanopia = filterDeficiencyProt(1);
const tritanopia = filterDeficiencyTrit(1);

/** Clamp to [0, 1] and round to the 8-bit grid, as `formatHex` does to a simulated colour. */
const to8Bit = (v: number): number => Math.round(Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0)) * 255) / 255;

/** The colour as a person with `vision` sees it. Typical vision returns the colour unchanged. */
export function simulateVision(color: SrgbColor, vision: SimulatedVision): SrgbColor {
  switch (vision) {
    case "typical":
      return color;
    case "deuteranopia":
    case "protanopia":
    case "tritanopia": {
      const filter = vision === "deuteranopia" ? deuteranopia : vision === "protanopia" ? protanopia : tritanopia;
      const out = filter({ mode: "rgb", r: color.r, g: color.g, b: color.b });
      return { r: to8Bit(out.r), g: to8Bit(out.g), b: to8Bit(out.b) };
    }
    default: {
      const unknown: never = vision;
      throw new Error(`unknown vision: ${String(unknown)}`);
    }
  }
}

function oklabDistance(a: SrgbColor, b: SrgbColor): number {
  const la = toOklab({ mode: "rgb", ...a });
  const lb = toOklab({ mode: "rgb", ...b });
  return Math.hypot(la.l - lb.l, la.a - lb.a, la.b - lb.b);
}

/** The closest pair and every pair below `floor` among `colors`, as a person with `vision` sees them. */
export function measureDistinctness(
  colors: ReadonlyArray<{ token: string; rgb: SrgbColor }>,
  vision: SimulatedVision,
  floor: number = DISTINCTNESS_FLOOR,
): DistinctnessMeasure {
  const seen = colors.map((c) => simulateVision(c.rgb, vision));
  let closest: DistinctPair | undefined;
  const belowFloor: DistinctPair[] = [];
  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      const pair = { a: colors[i]!.token, b: colors[j]!.token, distance: oklabDistance(seen[i]!, seen[j]!) };
      if (!closest || pair.distance < closest.distance) closest = pair;
      if (pair.distance < floor) belowFloor.push(pair);
    }
  }
  return { closest, belowFloor };
}

/** The closest pairwise OKLab distance under each vision, rounded to 4 places; 0 for fewer than two colours. */
export function closestDistanceByVision(colors: readonly SrgbColor[]): Record<SimulatedVision, number> {
  const named = colors.map((rgb, i) => ({ token: String(i), rgb }));
  const closest = (vision: SimulatedVision) => Number((measureDistinctness(named, vision).closest?.distance ?? 0).toFixed(4));
  return { typical: closest("typical"), deuteranopia: closest("deuteranopia"), protanopia: closest("protanopia"), tritanopia: closest("tritanopia") };
}
