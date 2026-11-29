/**
 * Measure a theme's mode as a closed system: its page, ink, comment and accent marks, with no
 * reference to the other mode. Pure. Numbers are rounded to 4 decimals so a summary reproduces
 * byte for byte on any platform.
 */
import { converter, differenceEuclidean, wcagContrast } from "culori";
import { apcaContrastExact, parseCssColorExact } from "../../../src/audit";

export type Polarity = "light" | "dark";

const toOklch = converter("oklch");
const oklabDistance = differenceEuclidean("oklab");
/** Below this OKLCH chroma a colour's hue says nothing. */
const HUED = 0.03;
/** Colours closer than this in OKLab count as the same colour. */
const SAME = 0.02;

export const round = (x: number) => Math.round(x * 1e4) / 1e4;
const lch = (hex: string) => {
  const c = toOklch(hex);
  if (!c) throw new Error(`not a colour: ${hex}`);
  return { l: c.l, c: c.c, h: c.h ?? 0 };
};
const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
/** APCA |Lc| of `text` on `background`, by theme-book's exact implementation. */
const lc = (text: string, background: string) => {
  const t = parseCssColorExact(text), b = parseCssColorExact(background);
  if (!t.ok || !b.ok) throw new Error(`not a colour: ${text} or ${background}`);
  return Math.abs(apcaContrastExact(t.rgb, b.rgb));
};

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
  /** APCA |Lc| of ink on the page; WCAG overrates light-on-dark, so read both (AGENTS.md). */
  inkLc: number;
  marks: number;
  markL: number | null;
  markLSpread: number | null;
  markC: number | null;
  weakestMarkOnPage: number | null;
  strongestMarkOnPage: number | null;
  /** APCA |Lc| of the weakest and strongest accent on the page. */
  weakestMarkLc: number | null;
  strongestMarkLc: number | null;
  closestHueGap: number | null;
  inkPageHueGap: number | null;
  commentOnPage: number | null;
  commentLc: number | null;
}

export interface Distribution { n: number; min: number; p25: number; median: number; p75: number; max: number }
export interface RuleCount { rule: string; holds: number; of: number }
export interface ModeSummary { themes: number; distributions: Record<string, Distribution | null>; rules: RuleCount[] }

export function measureMode(sample: ModeSample): ModeMeasure {
  const { page, ink } = sample;
  const marks: string[] = [];
  for (const m of sample.marks) {
    if (oklabDistance(m, ink) < SAME || oklabDistance(m, page) < SAME) continue;
    if (marks.every((x) => oklabDistance(m, x) >= SAME)) marks.push(m);
  }
  const P = lch(page), I = lch(ink);
  const out: ModeMeasure = {
    name: sample.name, polarity: sample.polarity,
    pageL: round(P.l), pageC: round(P.c), inkL: round(I.l), inkOnPage: round(wcagContrast(ink, page)), inkLc: round(lc(ink, page)),
    marks: marks.length, markL: null, markLSpread: null, markC: null,
    weakestMarkOnPage: null, strongestMarkOnPage: null, weakestMarkLc: null, strongestMarkLc: null, closestHueGap: null,
    inkPageHueGap: P.c >= 0.02 && I.c >= 0.02 ? round(hueGap(P.h, I.h)) : null,
    commentOnPage: sample.comment ? round(wcagContrast(sample.comment, page)) : null,
    commentLc: sample.comment ? round(lc(sample.comment, page)) : null,
  };
  if (marks.length >= 3) {
    const ls = marks.map((m) => lch(m).l), cs = marks.map((m) => lch(m).c);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const on = marks.map((m) => wcagContrast(m, page));
    const hues = marks.map(lch).filter((c) => c.c >= HUED).map((c) => c.h).sort((a, b) => a - b);
    out.markL = round(mean(ls));
    out.markLSpread = round(Math.sqrt(mean(ls.map((l) => (l - mean(ls)) ** 2))));
    out.markC = round(mean(cs));
    out.weakestMarkOnPage = round(Math.min(...on));
    out.strongestMarkOnPage = round(Math.max(...on));
    const lcs = marks.map((m) => lc(m, page));
    out.weakestMarkLc = round(Math.min(...lcs));
    out.strongestMarkLc = round(Math.max(...lcs));
    if (hues.length >= 2) out.closestHueGap = round(Math.min(...hues.map((h, i) => hueGap(h, hues[(i + 1) % hues.length]!))));
  }
  return out;
}

/** The rules a mode may keep, each counted over the modes where it can be measured. */
export const RULES: { rule: string; applies: (m: ModeMeasure) => boolean; holds: (m: ModeMeasure) => boolean }[] = [
  { rule: "page is nearly grey (OKLCH chroma <= 0.055)", applies: () => true, holds: (m) => m.pageC <= 0.055 },
  { rule: "ink clears 4.5:1 on the page", applies: () => true, holds: (m) => m.inkOnPage >= 4.5 },
  { rule: "comment is dimmer than ink", applies: (m) => m.commentOnPage !== null, holds: (m) => m.commentOnPage! < m.inkOnPage },
  { rule: "every accent clears 3:1 on the page", applies: (m) => m.weakestMarkOnPage !== null, holds: (m) => m.weakestMarkOnPage! >= 3 },
  { rule: "every accent clears 4.5:1 on the page", applies: (m) => m.weakestMarkOnPage !== null, holds: (m) => m.weakestMarkOnPage! >= 4.5 },
  { rule: "ink out-contrasts every accent", applies: (m) => m.strongestMarkOnPage !== null, holds: (m) => m.inkOnPage >= m.strongestMarkOnPage! },
  // The same rules in APCA, at theme-book's audit thresholds (Lc 60 for text, Lc 45 for non-text).
  { rule: "ink clears APCA Lc 60 on the page", applies: () => true, holds: (m) => m.inkLc >= 60 },
  { rule: "every accent clears APCA Lc 45 on the page", applies: (m) => m.weakestMarkLc !== null, holds: (m) => m.weakestMarkLc! >= 45 },
  { rule: "every accent clears APCA Lc 60 on the page", applies: (m) => m.weakestMarkLc !== null, holds: (m) => m.weakestMarkLc! >= 60 },
  { rule: "ink out-contrasts every accent in APCA", applies: (m) => m.strongestMarkLc !== null, holds: (m) => m.inkLc >= m.strongestMarkLc! },
  { rule: "comment is dimmer than ink in APCA", applies: (m) => m.commentLc !== null, holds: (m) => m.commentLc! < m.inkLc },
  { rule: "accents share a lightness band (spread <= 0.06)", applies: (m) => m.markLSpread !== null, holds: (m) => m.markLSpread! <= 0.06 },
  { rule: "no two hued accents within 17 degrees", applies: (m) => m.closestHueGap !== null, holds: (m) => m.closestHueGap! >= 17 },
  { rule: "ink within 15 degrees of the page's hue", applies: (m) => m.inkPageHueGap !== null, holds: (m) => m.inkPageHueGap! <= 15 },
];

function quantile(sorted: number[], q: number) {
  const k = (sorted.length - 1) * q, f = Math.floor(k);
  return sorted[f]! + (sorted[Math.min(f + 1, sorted.length - 1)]! - sorted[f]!) * (k - f);
}

export function distribution(xs: readonly number[]): Distribution | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return { n: s.length, min: round(s[0]!), p25: round(quantile(s, 0.25)), median: round(quantile(s, 0.5)), p75: round(quantile(s, 0.75)), max: round(s[s.length - 1]!) };
}

const MEASURED = ["pageL", "pageC", "inkL", "inkOnPage", "inkLc", "marks", "markL", "markLSpread", "markC", "weakestMarkOnPage", "strongestMarkOnPage", "weakestMarkLc", "strongestMarkLc", "closestHueGap", "inkPageHueGap", "commentOnPage", "commentLc"] as const;

export function summarize(measures: readonly ModeMeasure[]): ModeSummary {
  const distributions: Record<string, Distribution | null> = {};
  for (const k of MEASURED) distributions[k] = distribution(measures.map((m) => m[k]).filter((v): v is number => v !== null));
  const rules = RULES.map(({ rule, applies, holds }) => {
    const el = measures.filter(applies);
    return { rule, holds: el.filter(holds).length, of: el.length };
  });
  return { themes: measures.length, distributions, rules };
}

export interface StepMove { step: number; dL: Distribution; dC: Distribution; dH: Distribution; identical: number; of: number }

/** How each step of paired light and dark scales moves from light to dark, across chromatic scales. */
export function scaleMoves(light: Record<string, string[]>, dark: Record<string, string[]>, skip: readonly string[]): StepMove[] {
  const names = Object.keys(light).filter((n) => dark[n] && !skip.includes(n));
  const steps = light[names[0]!]!.length;
  return Array.from({ length: steps }, (_, i) => {
    const dL: number[] = [], dC: number[] = [], dH: number[] = [];
    let identical = 0;
    for (const n of names) {
      const a = lch(light[n]![i]!), b = lch(dark[n]![i]!);
      dL.push(b.l - a.l); dC.push(b.c - a.c); dH.push(hueGap(a.h, b.h));
      if (light[n]![i] === dark[n]![i]) identical++;
    }
    return { step: i + 1, dL: distribution(dL)!, dC: distribution(dC)!, dH: distribution(dH)!, identical, of: names.length };
  });
}
