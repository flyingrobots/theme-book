/**
 * Reads a stylesheet into its rule blocks and their custom properties, for `map` (ADR 0001,
 * stage 1). It keeps what a mode rule needs to match a block (the selector list, the enclosing
 * media query) and each declaration as written, in source order. It decides nothing about modes
 * or colours.
 */

/** One custom-property declaration, as written: `--name: value`, comments and `!important` removed. */
export interface Declaration {
  readonly name: string;
  readonly value: string;
  /** The declaration's position among every custom-property declaration in the stylesheet, from 0. */
  readonly order: number;
}

/** A style rule's block and the custom properties declared directly in it. */
export interface RuleBlock {
  /** The selector list as written, split at its top-level commas, each trimmed with its whitespace collapsed. */
  readonly selectors: readonly string[];
  /** The query of the one `@media` the block is inside, as written with its whitespace collapsed; null when none. */
  readonly media: string | null;
  /**
   * True when no mode rule can match the block: it is inside an at-rule other than `@layer`,
   * `@supports` and one `@media` (such as `@container`, `@keyframes` or a second, nested
   * `@media`), or nested inside another style rule.
   */
  readonly unmatchable: boolean;
  readonly declarations: readonly Declaration[];
}

export interface Stylesheet {
  readonly blocks: readonly RuleBlock[];
}

/** The stylesheet is not CSS: its bytes are not text, or its braces, strings or comments do not close. */
export class StylesheetSyntaxError extends Error {
  override name = "StylesheetSyntaxError";
}

/** Decodes a stylesheet's bytes as UTF-8, refusing bytes that are not text. */
export function decodeStylesheet(bytes: Uint8Array): string {
  void bytes;
  throw new Error("not implemented");
}

/** Parses a stylesheet's text into its rule blocks. Throws `StylesheetSyntaxError` when it is not CSS. */
export function parseStylesheet(text: string): Stylesheet {
  void text;
  throw new Error("not implemented");
}
