/**
 * The SVG UI specimen: a theme drawn as an ordinary shadcn interface (heading, body text, muted
 * text, card, input with focus ring, primary and secondary buttons, accent chip, destructive
 * action and a five-bar chart), one panel per mode. Deterministic and browser-free.
 */
import type { AuditReport, TokenMapWithMeta } from "./audit";
import type { BuiltTheme } from "./books";

export type Polarity = "light" | "dark";

/** One element of a panel. `parent` names the box it must sit inside; siblings must not overlap. */
export interface LayoutBox {
  id: string;
  parent: "panel" | "card" | "chart";
  kind: "rect" | "text";
  x: number;
  y: number;
  w: number;
  h: number;
  baseline?: number;
  text?: string;
  fontSize?: number;
  mono?: boolean;
}

/** The text a panel shows. Only the strings that change between panels. */
export interface PanelText {
  title: string;
  subtitle: string;
  audit: string;
  seed: string;
  tokens: string;
  chartTitle: string;
}

/** A token the specimen drew from another token, because the theme has none of that name. */
export interface Substitution {
  mode: Polarity;
  token: string;
  /** The token it was drawn from, or null when none fits and the element is drawn as an outline. */
  from: string | null;
}

/** One panel: a mode's colours, and its text. */
export interface Panel {
  polarity: Polarity;
  text: PanelText;
  substitutions: Substitution[];
}

export const SPECIMEN_PANEL = { w: 564, h: 380 } as const;
export const BAR_HEIGHTS = [40, 56, 30, 48, 24];

export function panelLayout(_w: number, _h: number, _t: PanelText): LayoutBox[] {
  throw new Error("not implemented");
}

export function builtThemePanels(_theme: BuiltTheme, _label: { name: string; subtitle: string }): Panel[] {
  throw new Error("not implemented");
}

export function tokenFilePanels(_parsed: TokenMapWithMeta, _report: AuditReport, _name: string): Panel[] {
  throw new Error("not implemented");
}

export function specimenSvg(_rows: Panel[][], _ariaLabel: string): string {
  throw new Error("not implemented");
}
