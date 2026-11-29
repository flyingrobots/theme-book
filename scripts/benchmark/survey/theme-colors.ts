/**
 * Read a VS Code colour theme as data: its page, ink, comment colour and syntax colours.
 * Pure: the caller supplies the theme's files through `ThemeFiles`, so nothing here touches the
 * filesystem or the network. Used by the theme survey (`capture.ts`).
 */

/** The syntax colours the survey reads, each the TextMate scope it resolves. */
export const SYNTAX_SLOTS = {
  keyword: "keyword.control",
  string: "string.quoted.double",
  function: "entity.name.function",
  type: "entity.name.type.class",
  number: "constant.numeric",
  constant: "constant.language",
  tag: "entity.name.tag",
  attribute: "entity.other.attribute-name",
} as const;
export type SyntaxSlot = keyof typeof SYNTAX_SLOTS;
export const COMMENT_SCOPE = "comment.line";

/** VS Code's own editor colours, used when a theme sets none (what the editor then shows). */
export const VSCODE_DEFAULTS = {
  light: { page: "#ffffff", ink: "#000000" },
  dark: { page: "#1e1e1e", ink: "#d4d4d4" },
} as const;

/** A theme's files, by path inside its package. */
export interface ThemeFiles { read(path: string): string }

export interface ThemeColors {
  page: string;
  ink: string;
  comment: string | null;
  marks: Record<SyntaxSlot, string | null>;
  /** Which of page and ink fell back to VS Code's defaults. */
  defaults: ("page" | "ink")[];
}

/** Parse JSON with comments and trailing commas, as VS Code reads theme files. */
export function parseJsonc(text: string): unknown {
  throw new Error("not implemented");
}

/** Parse an XML property list (a `.tmTheme`) into plain values. */
export function parsePlist(text: string): unknown {
  throw new Error("not implemented");
}

/** The foreground the theme's token rules give `scope`, by TextMate precedence. */
export function resolveScope(tokenColors: readonly unknown[], scope: string): string | undefined {
  throw new Error("not implemented");
}

/** A colour as `#rrggbb`, with any alpha composited over `page`; null when it is not a hex colour. */
export function normalizeHex(value: unknown, page?: string): string | null {
  throw new Error("not implemented");
}

/** Read the theme at `path`, following `include`, and resolve its colours. */
export function readTheme(files: ThemeFiles, path: string, declared: "light" | "dark"): ThemeColors {
  throw new Error("not implemented");
}
