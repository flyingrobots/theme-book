/**
 * Mode rules and what they make of a stylesheet: which of its blocks apply in which mode, and so
 * each mode's custom properties, later declarations overriding earlier ones as in the cascade.
 */
import type { ModeName } from "../roles";
import type { ModeRule } from "./dialect";
import { collapseWhitespace, type RuleBlock, type Stylesheet } from "./stylesheet";

/**
 * theme-book's own mode rules, used when no dialect applied has any: `:root` (or `html`) in both
 * modes, with a dark (or light) override by `prefers-color-scheme`, by a `.dark` or `.light` class
 * (alone or on `:root` or `html`), or by a `data-theme` or `data-mode` attribute.
 */
export const DEFAULT_MODE_RULES: readonly ModeRule[] = [
  { selector: ":root", applies_in: ["light", "dark"] },
  { selector: ":root", media: "(prefers-color-scheme: light)", applies_in: ["light"] },
  { selector: ":root", media: "(prefers-color-scheme: dark)", applies_in: ["dark"] },
  { selector: ".light", applies_in: ["light"] },
  { selector: ".dark", applies_in: ["dark"] },
  { selector: '[data-theme="light"]', applies_in: ["light"] },
  { selector: '[data-theme="dark"]', applies_in: ["dark"] },
  // The forms the audit also reads (src/audit.ts, classifyCssSelector), so that map and audit agree
  // on the same stylesheet. Added after the first seven, so their positions do not move.
  { selector: "html", applies_in: ["light", "dark"] },
  { selector: "html", media: "(prefers-color-scheme: light)", applies_in: ["light"] },
  { selector: "html", media: "(prefers-color-scheme: dark)", applies_in: ["dark"] },
  { selector: ":root.light", applies_in: ["light"] },
  { selector: ":root.dark", applies_in: ["dark"] },
  { selector: "html.light", applies_in: ["light"] },
  { selector: "html.dark", applies_in: ["dark"] },
  { selector: '[data-mode="light"]', applies_in: ["light"] },
  { selector: '[data-mode="dark"]', applies_in: ["dark"] },
];

/** A media query as a mode rule compares it: whitespace collapsed, none inside parentheses or before a colon. */
function mediaKey(query: string): string {
  return collapseWhitespace(query).replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replace(/\s*:\s*/g, ": ");
}

/** The position in `rules` of the first rule that matches `block`, or null when none does. */
export function matchModeRule(block: RuleBlock, rules: readonly ModeRule[]): number | null {
  if (block.unmatchable) return null;
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i]!;
    if (!block.selectors.includes(collapseWhitespace(rule.selector))) continue;
    const media = rule.media === undefined ? null : mediaKey(rule.media);
    if ((block.media === null ? null : mediaKey(block.media)) === media) return i;
  }
  return null;
}

/** A custom property's winning declaration in one mode. */
export interface ModeDeclaration {
  readonly value: string;
  /** The position in the mode rules of the rule whose block declares it. */
  readonly rule: number;
  /** The declaration's position in the stylesheet. */
  readonly order: number;
}

/** Each mode's custom properties: name to winning declaration. */
export type ModeEnvironments = Readonly<Record<ModeName, ReadonlyMap<string, ModeDeclaration>>>;

export function modeEnvironments(sheet: Stylesheet, rules: readonly ModeRule[]): ModeEnvironments {
  const matched: ModeDeclaration[] = [];
  const names = new Map<number, string>();
  for (const block of sheet.blocks) {
    const rule = matchModeRule(block, rules);
    if (rule === null) continue;
    for (const d of block.declarations) {
      matched.push({ value: d.value, rule, order: d.order });
      names.set(d.order, d.name);
    }
  }
  // Blocks close inside out, so a block's declarations are not in source order across blocks.
  matched.sort((a, b) => a.order - b.order);
  const env = (mode: ModeName) => {
    const m = new Map<string, ModeDeclaration>();
    for (const d of matched) if (rules[d.rule]!.applies_in.includes(mode)) m.set(names.get(d.order)!, d);
    return m;
  };
  return { light: env("light"), dark: env("dark") };
}
