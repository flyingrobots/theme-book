/**
 * Mode rules and what they make of a stylesheet: which of its blocks apply in which mode, and so
 * each mode's custom properties, later declarations overriding earlier ones as in the cascade.
 */
import type { ModeName } from "../roles";
import type { ModeRule } from "./dialect";
import type { RuleBlock, Stylesheet } from "./stylesheet";

/**
 * theme-book's own mode rules, used when no dialect applied has any: `:root` in both modes, with
 * a dark (or light) override by `prefers-color-scheme`, by a `.dark` or `.light` class or by a
 * `data-theme` attribute.
 */
export const DEFAULT_MODE_RULES: readonly ModeRule[] = [];

/** The position in `rules` of the first rule that matches `block`, or null when none does. */
export function matchModeRule(block: RuleBlock, rules: readonly ModeRule[]): number | null {
  void block;
  void rules;
  throw new Error("not implemented");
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
  void sheet;
  void rules;
  throw new Error("not implemented");
}
