/**
 * A stylesheet read with the offset of every part kept, for commands that change a stylesheet in
 * place rather than writing it out again.
 */

/** The stylesheet is not CSS: its braces, strings or comments do not close. */
export class StylesheetSyntaxError extends Error {
  override name = "StylesheetSyntaxError";
}
