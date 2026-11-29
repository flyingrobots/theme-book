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

/** The visions rule D1 is checked under. Tritanopia is not one: the theme model does not declare it. */
export type Vision = "typical" | "deuteranopia" | "protanopia";

export const VISIONS: readonly Vision[] = ["typical", "deuteranopia", "protanopia"];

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

/** The colour as a person with `vision` sees it. Typical vision returns the colour unchanged. */
export function simulateVision(_color: SrgbColor, _vision: Vision): SrgbColor {
  throw new Error("not implemented");
}

/** The closest pair and every pair below `floor` among `colors`, as a person with `vision` sees them. */
export function measureDistinctness(
  _colors: ReadonlyArray<{ token: string; rgb: SrgbColor }>,
  _vision: Vision,
  _floor: number = DISTINCTNESS_FLOOR,
): DistinctnessMeasure {
  throw new Error("not implemented");
}

/** The closest pairwise OKLab distance under each vision, rounded to 4 places; 0 for fewer than two colours. */
export function closestDistanceByVision(_colors: readonly SrgbColor[]): Record<Vision, number> {
  throw new Error("not implemented");
}
