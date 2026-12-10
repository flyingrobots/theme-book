/**
 * Merges a theme theme-book rendered as CSS into a stylesheet that already exists, for
 * `theme --out` (flyingrobots/theme-book#16).
 *
 * The theme owns the tokens it sets, mode by mode; the stylesheet owns everything else. A token
 * the theme sets has its value rewritten where it stands, in every block of its mode. A token the
 * theme sets that a block lacks is added at the end of that block. A mode the stylesheet has no
 * block for gets one, beside the other mode's block. Every other byte is kept as written: unknown
 * and non-colour tokens, other rules, at-rules and comments. The theme's recipe comments replace
 * those of an earlier theme at the top of the stylesheet, or are added there.
 *
 * Which blocks hold a mode is decided as `audit` decides it (`classifyCssSelector`,
 * `mediaColorScheme`), so the merge writes the blocks the audit reads.
 */
import { classifyCssSelector, mediaColorScheme } from "./audit";
import { applyEdits, readStylesheetSource, type Edit, type SourceBlock, type StylesheetSource } from "./stylesheet-source";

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

type Mode = "light" | "dark";

/** A comment theme-book writes as a recipe line at the top of a CSS theme (src/render.ts). */
const RECIPE_COMMENT = /^\/\* (?:theme-book |book extension )/;

/**
 * The mode a block holds, or null when no mode rule reads it: a block that is not a style rule,
 * one nested in another style rule, or one inside an at-rule other than `@layer`, `@supports` and
 * a `prefers-color-scheme` `@media`.
 */
function modeOf(source: StylesheetSource, block: SourceBlock): { mode: Mode; scheme: Mode | null } | null {
  if (block.kind !== "rule") return null;
  let scheme: Mode | null = null;
  for (let p = block.parent; p !== null; p = source.blocks[p]!.parent) {
    const parent = source.blocks[p]!;
    if (parent.kind === "rule") return null;
    const keyword = (/^@[A-Za-z-]+/.exec(parent.prelude)?.[0] ?? "").toLowerCase();
    if (keyword === "@layer" || keyword === "@supports") continue;
    if (keyword !== "@media") return null;
    const media = mediaColorScheme(parent.prelude);
    if (media === null) return null;
    scheme ??= media;
  }
  const mode = classifyCssSelector(block.prelude, scheme);
  return mode === null ? null : { mode, scheme };
}

/** The whitespace a line starts with, when nothing else precedes `offset` on its line; otherwise null. */
function indentBefore(text: string, offset: number): string | null {
  const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
  const prefix = text.slice(lineStart, offset);
  return /^[ \t]*$/.test(prefix) ? prefix : null;
}

const blockIndent = (text: string, block: SourceBlock) => indentBefore(text, block.start) ?? "";

/** The indentation a declaration added to `block` takes: that of its last declaration, or one step in from the block. */
function declarationIndent(text: string, block: SourceBlock): string {
  const last = block.declarations[block.declarations.length - 1];
  return (last && indentBefore(text, last.start)) ?? blockIndent(text, block) + "  ";
}

/** The theme, read mode by mode: each mode's selector and its tokens in order. */
interface ThemeModes {
  readonly order: readonly Mode[];
  readonly selector: ReadonlyMap<Mode, string>;
  readonly tokens: ReadonlyMap<Mode, ReadonlyMap<string, string>>;
  /** The theme's recipe comments, as written; empty when it has none. */
  readonly header: string;
}

function readTheme(theme: string): ThemeModes {
  const source = readStylesheetSource(theme);
  const order: Mode[] = [];
  const selector = new Map<Mode, string>();
  const tokens = new Map<Mode, Map<string, string>>();
  for (const block of source.blocks) {
    const found = modeOf(source, block);
    if (found === null) continue;
    if (!tokens.has(found.mode)) {
      order.push(found.mode);
      selector.set(found.mode, block.prelude);
      tokens.set(found.mode, new Map());
    }
    for (const d of block.declarations) tokens.get(found.mode)!.set(d.name, theme.slice(d.value.start, d.value.end));
  }
  const firstBlock = source.blocks[0]?.start ?? theme.length;
  const leading = source.comments.filter((c) => c.end <= firstBlock);
  const header = leading.length === 0 ? "" : theme.slice(leading[0]!.start, leading[leading.length - 1]!.end);
  return { order, selector, tokens, header };
}

/** The edit that puts the theme's recipe comments at the top, in place of an earlier theme's. */
function headerEdit(source: StylesheetSource, header: string): Edit | null {
  if (header === "") return null;
  const { text } = source;
  let top = text.startsWith("﻿") ? 1 : 0;
  if (text.startsWith("@charset", top)) {
    top = text.indexOf(";", top) + 1;
    if (text[top] === "\n") top++;
  }
  const recipe = [];
  let at = top;
  for (const comment of source.comments) {
    if (comment.start < at || text.slice(at, comment.start).trim() !== "") break;
    if (!RECIPE_COMMENT.test(text.slice(comment.start, comment.end))) break;
    recipe.push(comment);
    at = comment.end;
  }
  if (recipe.length === 0) return { start: top, end: top, text: header + "\n" };
  return { start: recipe[0]!.start, end: recipe[recipe.length - 1]!.end, text: header };
}

/** Merges `theme` (CSS as `renderThemeCss` writes it) into `stylesheet`. Throws `StylesheetSyntaxError` when either is not CSS. */
export function mergeTheme(stylesheet: string, theme: string): MergedStylesheet {
  const modes = readTheme(theme);
  const total = [...modes.tokens.values()].reduce((n, m) => n + m.size, 0);
  const source = readStylesheetSource(stylesheet);
  if (stylesheet.trim() === "") return { text: theme, report: { replaced: 0, preserved: 0, added: total } };

  const { text } = source;
  const edits: Edit[] = [];
  let replaced = 0;
  let preserved = 0;
  let added = 0;

  // Replace every declaration of a token the theme sets in a block of its mode; keep the rest.
  // Blocks of one mode are grouped by selector and enclosing colour-scheme query: each group is
  // one way the stylesheet states the mode (`.dark`, or `:root` under `prefers-color-scheme: dark`).
  const groups = new Map<Mode, Map<string, { blocks: SourceBlock[]; declared: Set<string> }>>();
  for (const block of source.blocks) {
    const found = modeOf(source, block);
    const own = found === null ? undefined : modes.tokens.get(found.mode);
    for (const d of block.declarations) {
      const value = own?.get(d.name);
      if (value === undefined) {
        preserved++;
        continue;
      }
      edits.push({ start: d.value.start, end: d.value.end, text: value });
      replaced++;
    }
    if (found === null) continue;
    const byKey = groups.get(found.mode) ?? new Map<string, { blocks: SourceBlock[]; declared: Set<string> }>();
    groups.set(found.mode, byKey);
    const key = `${found.scheme ?? ""}|${block.prelude}`;
    const group = byKey.get(key) ?? { blocks: [], declared: new Set<string>() };
    byKey.set(key, group);
    group.blocks.push(block);
    for (const d of block.declarations) group.declared.add(d.name);
  }

  // The blocks the missing tokens of each mode go into: the last block of every group that
  // already declares a token the theme sets, or else the last block written with the theme's own
  // selector and no colour-scheme query, as a file of non-colour tokens only has it.
  const targets = new Map<Mode, { block: SourceBlock; declared: Set<string> }[]>();
  for (const mode of modes.order) {
    const own = modes.tokens.get(mode)!;
    const all = [...(groups.get(mode)?.values() ?? [])];
    let chosen = all.filter((g) => [...g.declared].some((n) => own.has(n)));
    if (chosen.length === 0) chosen = all.filter((g) => g.blocks[0]!.prelude === modes.selector.get(mode) && modeOf(source, g.blocks[0]!)!.scheme === null);
    targets.set(mode, chosen.map((g) => ({ block: g.blocks[g.blocks.length - 1]!, declared: g.declared })));
  }

  // Added declarations end in `;`, except the last one in a block whose own last declaration had no
  // semicolon: that block keeps its style, as the Red test "gets one before the added tokens" pins.
  const declarations = (names: [string, string][], indent: string, lastSemicolon = true) =>
    names.map(([n, v], i) => `\n${indent}${n}: ${v}${i === names.length - 1 && !lastSemicolon ? "" : ";"}`).join("");

  const atEnd: string[] = [];
  for (const mode of modes.order) {
    const own = modes.tokens.get(mode)!;
    const into = targets.get(mode)!;
    for (const { block, declared } of into) {
      const missing = [...own].filter(([n]) => !declared.has(n));
      if (missing.length === 0) continue;
      if (block.unterminatedAt !== null) edits.push({ start: block.unterminatedAt, end: block.unterminatedAt, text: ";" });
      edits.push({ start: block.contentEnd, end: block.contentEnd, text: declarations(missing, declarationIndent(text, block), block.unterminatedAt === null) });
      added += missing.length;
    }
    if (into.length > 0) continue;

    // No block holds this mode: write one beside the other mode's block, at its indentation.
    const selector = modes.selector.get(mode)!;
    const anchorMode = modes.order.find((m) => m !== mode && targets.get(m)!.length > 0);
    const anchors = anchorMode === undefined ? [] : targets.get(anchorMode)!;
    added += own.size;
    if (anchors.length === 0) {
      atEnd.push(`${selector} {${declarations([...own], "  ")}\n}`);
      continue;
    }
    const before = modes.order.indexOf(mode) < modes.order.indexOf(anchorMode!);
    const anchor = before ? anchors[0]!.block : anchors[anchors.length - 1]!.block;
    const indent = blockIndent(text, anchor);
    const block = `${selector} {${declarations([...own], declarationIndent(text, anchor))}\n${indent}}`;
    if (before) edits.push({ start: anchor.start, end: anchor.start, text: `${block}\n\n${indent}` });
    else edits.push({ start: anchor.close + 1, end: anchor.close + 1, text: `\n\n${indent}${block}` });
  }
  if (atEnd.length > 0) edits.push({ start: text.length, end: text.length, text: `${text.endsWith("\n") ? "\n" : "\n\n"}${atEnd.join("\n\n")}\n` });

  const header = headerEdit(source, modes.header);
  // First, so that it precedes anything else inserted at the top.
  if (header !== null) edits.unshift(header);
  return { text: applyEdits(text, edits), report: { replaced, preserved, added } };
}
