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
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    throw new StylesheetSyntaxError("its bytes are not UTF-8 text");
  }
  if (text.includes("\u0000")) throw new StylesheetSyntaxError("it holds a NUL byte, so it is not text");
  return text;
}

/** Collapses runs of whitespace to one space and trims. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** `text` with its comments removed, strings kept as written. */
function stripComments(text: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quote !== null) {
      out += ch;
      if (ch === "\\" && i + 1 < text.length) out += text[++i]!;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end === -1) throw new StylesheetSyntaxError("a comment is never closed");
      i = end + 1;
      out += " ";
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    out += ch;
  }
  if (quote !== null) throw new StylesheetSyntaxError("a string is never closed");
  return out;
}

/** Splits at the commas outside parentheses and brackets: `:is(a, b), c` is two selectors. */
function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quote !== null) {
      current += ch;
      if (ch === "\\" && i + 1 < text.length) current += text[++i]!;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === separator && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

/** A selector list as a mode rule compares it: split at top-level commas, whitespace collapsed. */
export function selectorList(header: string): string[] {
  return splitTopLevel(header, ",").map(collapseWhitespace).filter((s) => s.length > 0);
}

type Frame =
  | { readonly kind: "rule"; readonly header: string; readonly declarations: Declaration[]; readonly unmatchable: boolean; readonly media: string | null }
  | { readonly kind: "layer" | "media" | "other"; readonly header: string };

/** Parses a stylesheet's text into its rule blocks. Throws `StylesheetSyntaxError` when it is not CSS. */
export function parseStylesheet(text: string): Stylesheet {
  const source = stripComments(text.startsWith("﻿") ? text.slice(1) : text);
  const blocks: RuleBlock[] = [];
  const stack: Frame[] = [];
  let order = 0;
  let buf = "";
  let quote: string | null = null;
  let parens = 0;

  const top = (): Frame | undefined => stack[stack.length - 1];

  /** One `;`-ended segment of the current block: a declaration in a rule, a statement at the top. */
  const segment = (raw: string) => {
    const text = raw.trim();
    if (text.length === 0) return;
    const frame = top();
    if (frame === undefined) {
      if (!text.startsWith("@")) throw new StylesheetSyntaxError(`text outside any rule: ${JSON.stringify(collapseWhitespace(text).slice(0, 40))}`);
      return;
    }
    if (frame.kind !== "rule" || !text.startsWith("--")) return;
    const colon = text.indexOf(":");
    if (colon === -1) return;
    const name = text.slice(0, colon).trim();
    const value = collapseWhitespace(text.slice(colon + 1)).replace(/\s*!\s*important$/i, "");
    frame.declarations.push({ name, value, order: order++ });
  };

  const open = (header: string) => {
    if (header.length === 0) throw new StylesheetSyntaxError("a block has no selector or at-rule before its {");
    const enclosing = stack;
    const insideRule = enclosing.some((f) => f.kind === "rule");
    const insideOther = enclosing.some((f) => f.kind === "other");
    const medias = enclosing.filter((f) => f.kind === "media");
    if (header.startsWith("@")) {
      const keyword = (header.match(/^@[A-Za-z-]+/)?.[0] ?? "").toLowerCase();
      const kind = keyword === "@layer" || keyword === "@supports" ? "layer" : keyword === "@media" ? "media" : "other";
      stack.push({ kind, header });
      return;
    }
    stack.push({
      kind: "rule",
      header,
      declarations: [],
      unmatchable: insideRule || insideOther || medias.length > 1,
      media: medias.length === 1 ? collapseWhitespace(medias[0]!.header.slice("@media".length)) : null,
    });
  };

  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!;
    if (quote !== null) {
      buf += ch;
      if (ch === "\\" && i + 1 < source.length) buf += source[++i]!;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
    } else if (ch === "(") {
      parens++;
      buf += ch;
    } else if (ch === ")") {
      parens = Math.max(0, parens - 1);
      buf += ch;
    } else if (ch === ";" && parens === 0) {
      segment(buf);
      buf = "";
    } else if (ch === "{") {
      open(collapseWhitespace(buf));
      buf = "";
      parens = 0;
    } else if (ch === "}") {
      const frame = stack.pop();
      if (frame === undefined) throw new StylesheetSyntaxError("a } closes no block");
      stack.push(frame);
      segment(buf);
      stack.pop();
      buf = "";
      parens = 0;
      if (frame.kind === "rule") {
        blocks.push({ selectors: selectorList(frame.header), media: frame.media, unmatchable: frame.unmatchable, declarations: frame.declarations });
      }
    } else {
      buf += ch;
    }
  }
  if (stack.length > 0) throw new StylesheetSyntaxError(`a block is never closed: ${JSON.stringify(stack[stack.length - 1]!.header.slice(0, 40))}`);
  if (buf.trim().length > 0) throw new StylesheetSyntaxError(`text outside any rule: ${JSON.stringify(collapseWhitespace(buf).slice(0, 40))}`);
  return { blocks };
}
