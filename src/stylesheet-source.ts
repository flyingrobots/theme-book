/**
 * A stylesheet read with the offset of every part kept, for commands that change a stylesheet in
 * place rather than writing it out again: `theme --out` merging into an existing stylesheet
 * (flyingrobots/theme-book#16), and `export` writing changed values back (ADR 0001, stage 5).
 *
 * It finds blocks, their preludes and the custom-property declarations directly in each, and
 * nothing more: it does not decide modes or read colours. Every byte it does not report is left to
 * the caller to keep, so a change made with `applyEdits` touches only the spans it names.
 */

/** A half-open range of offsets into the stylesheet's text: `[start, end)`. */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** One custom-property declaration, as written. */
export interface SourceDeclaration {
  /** The property name, `--background`. */
  readonly name: string;
  /** Offset of the name's first character. */
  readonly start: number;
  /** The value, without the whitespace and comments at its edges and without `!important`. */
  readonly value: Span;
  readonly important: boolean;
}

/** A `{ … }` block: a style rule (`:root { … }`) or an at-rule (`@layer base { … }`). */
export interface SourceBlock {
  readonly kind: "rule" | "at-rule";
  /** The selector list or at-rule before the `{`, comments removed and whitespace collapsed. */
  readonly prelude: string;
  /** Offset of the prelude's first character. */
  readonly start: number;
  /** Offsets of the block's `{` and its matching `}`. */
  readonly open: number;
  readonly close: number;
  /** Index in `blocks` of the enclosing block; null at the top level. */
  readonly parent: number | null;
  /** The custom-property declarations directly in this block, in source order. */
  readonly declarations: readonly SourceDeclaration[];
  /** Offset just past the block's last character before `}` that is not whitespace. */
  readonly contentEnd: number;
  /**
   * Where a `;` must go before anything is appended to the block, because its last statement has
   * none (`:root { --a: 1 }`); null when the block's content ends terminated, or is empty.
   */
  readonly unterminatedAt: number | null;
}

export interface StylesheetSource {
  readonly text: string;
  /** Every block, in the order its `{` appears. */
  readonly blocks: readonly SourceBlock[];
  /** Every comment, in source order. */
  readonly comments: readonly Span[];
}

/** The stylesheet is not CSS: its braces, strings or comments do not close. */
export class StylesheetSyntaxError extends Error {
  override name = "StylesheetSyntaxError";
}

const isSpace = (ch: string | undefined) => ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";

interface OpenBlock {
  kind: "rule" | "at-rule";
  prelude: string;
  start: number;
  open: number;
  close: number;
  parent: number | null;
  declarations: SourceDeclaration[];
  contentEnd: number;
  unterminatedAt: number | null;
}

/** Reads a stylesheet's text into its blocks and declarations. Throws `StylesheetSyntaxError` when it is not CSS. */
export function readStylesheetSource(text: string): StylesheetSource {
  const comments: Span[] = [];
  const commentByEnd = new Map<number, Span>();
  const blocks: OpenBlock[] = [];
  const stack: number[] = [];
  let segmentStart = 0;
  let parens = 0;

  /** The first offset at or after `from`, before `to`, that is neither whitespace nor a comment. */
  const skipForward = (from: number, to: number): number => {
    let p = from;
    while (p < to) {
      if (isSpace(text[p])) p++;
      else if (text.startsWith("/*", p)) p = text.indexOf("*/", p + 2) + 2;
      else break;
    }
    return Math.min(p, to);
  };

  /** The offset just past the last character before `to`, at or after `floor`, that is neither whitespace nor a comment. */
  const skipBackward = (to: number, floor: number): number => {
    let p = to;
    for (;;) {
      while (p > floor && isSpace(text[p - 1])) p--;
      const comment = commentByEnd.get(p);
      if (comment !== undefined && comment.start >= floor) p = comment.start;
      else return p;
    }
  };

  /** A `;`-ended (or `}`-ended) statement inside the current block, spanning `[from, to)`. */
  const statement = (from: number, to: number, terminated: boolean) => {
    const top = stack.length > 0 ? blocks[stack[stack.length - 1]!]! : undefined;
    const first = skipForward(from, to);
    if (top === undefined) return;
    if (first >= to) {
      if (terminated) top.unterminatedAt = null;
      return;
    }
    const last = skipBackward(to, first);
    top.unterminatedAt = terminated ? null : last;
    if (!text.startsWith("--", first)) return;
    const colon = text.indexOf(":", first);
    if (colon === -1 || colon >= to) return;
    const name = text.slice(first, colon).trim();
    const valueStart = skipForward(colon + 1, to);
    let valueEnd = Math.max(valueStart, skipBackward(to, valueStart));
    const important = /!\s*important$/i.exec(text.slice(valueStart, valueEnd));
    if (important !== null) valueEnd = skipBackward(valueStart + important.index, valueStart);
    top.declarations.push({ name, start: first, value: { start: valueStart, end: valueEnd }, important: important !== null });
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end === -1) throw new StylesheetSyntaxError("a comment is never closed");
      const span = { start: i, end: end + 2 };
      comments.push(span);
      commentByEnd.set(span.end, span);
      i = end + 1;
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== ch) j += text[j] === "\\" ? 2 : 1;
      if (j >= text.length) throw new StylesheetSyntaxError("a string is never closed");
      i = j;
    } else if (ch === "\\") {
      i++;
    } else if (ch === "(") {
      parens++;
    } else if (ch === ")") {
      parens = Math.max(0, parens - 1);
    } else if (ch === ";" && parens === 0) {
      statement(segmentStart, i, true);
      segmentStart = i + 1;
    } else if (ch === "{") {
      const start = skipForward(segmentStart, i);
      const raw = text.slice(start, i).replace(/\/\*[\s\S]*?\*\//g, " ");
      const prelude = raw.replace(/\s+/g, " ").trim();
      const parent = stack.length > 0 ? stack[stack.length - 1]! : null;
      blocks.push({ kind: prelude.startsWith("@") ? "at-rule" : "rule", prelude, start, open: i, close: -1, parent, declarations: [], contentEnd: i + 1, unterminatedAt: null });
      stack.push(blocks.length - 1);
      segmentStart = i + 1;
      parens = 0;
    } else if (ch === "}") {
      if (stack.length === 0) throw new StylesheetSyntaxError("a } closes no block");
      statement(segmentStart, i, false);
      const block = blocks[stack.pop()!]!;
      block.close = i;
      let end = i;
      while (end > block.open + 1 && isSpace(text[end - 1])) end--;
      block.contentEnd = end;
      if (stack.length > 0) blocks[stack[stack.length - 1]!]!.unterminatedAt = null;
      segmentStart = i + 1;
      parens = 0;
    }
  }
  if (stack.length > 0) throw new StylesheetSyntaxError("a block is never closed");
  return { text, blocks, comments };
}

/** A change to a stylesheet's text: replace `[start, end)` with `text` (an insertion when they are equal). */
export interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/**
 * Applies edits to `text`. Edits may not overlap; edits at the same offset apply in the order
 * given. Every byte outside the edited spans is kept.
 */
export function applyEdits(text: string, edits: readonly Edit[]): string {
  const ordered = edits.map((e, i) => ({ e, i })).sort((a, b) => a.e.start - b.e.start || a.i - b.i);
  let out = "";
  let at = 0;
  for (const { e } of ordered) {
    if (e.start < at || e.end < e.start || e.end > text.length) throw new RangeError(`edit [${e.start}, ${e.end}) overlaps another or falls outside the text`);
    out += text.slice(at, e.start) + e.text;
    at = e.end;
  }
  return out + text.slice(at);
}
