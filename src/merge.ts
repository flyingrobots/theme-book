/**
 * Merges a theme theme-book rendered as CSS into a stylesheet that already exists, for
 * `theme --out` (flyingrobots/theme-book#16).
 */

/** What a merge did, counted in custom-property declarations. */
export interface MergeReport {
  /** Declarations of tokens the theme sets, whose values were rewritten in place. */
  readonly replaced: number;
  /** Declarations of tokens the theme does not set, left exactly as written. */
  readonly preserved: number;
  /** Declarations of tokens the theme sets that the stylesheet lacked, inserted. */
  readonly added: number;
}

export interface MergedStylesheet {
  readonly text: string;
  readonly report: MergeReport;
}

/** Merges `theme` (CSS as `renderThemeCss` writes it) into `stylesheet`. */
export function mergeTheme(stylesheet: string, theme: string): MergedStylesheet {
  void stylesheet;
  void theme;
  throw new Error("not implemented");
}
