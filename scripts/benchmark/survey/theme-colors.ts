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
  let out = "";
  let quote = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quote) {
      out += c;
      if (c === "\\") { out += text[i + 1] ?? ""; i++; }
      else if (c === '"') quote = false;
      continue;
    }
    if (c === '"') { quote = true; out += c; continue; }
    if (c === "/" && text[i + 1] === "/") { const end = text.indexOf("\n", i); i = end < 0 ? text.length : end - 1; continue; }
    if (c === "/" && text[i + 1] === "*") { const end = text.indexOf("*/", i + 2); i = end < 0 ? text.length : end + 1; continue; }
    out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

/** Parse an XML property list (a `.tmTheme`) into plain values. */
export function parsePlist(text: string): unknown {
  const tokens = [...text.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->/g, "").matchAll(/<(\/?)([A-Za-z]+)[^>]*?(\/?)>|([^<]+)/g)];
  let i = 0;
  const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const next = () => {
    while (i < tokens.length && tokens[i]![4] !== undefined && tokens[i]![4]!.trim() === "") i++;
    return tokens[i++];
  };
  const text_ = (tag: string) => {
    let body = "";
    while (i < tokens.length && !(tokens[i]![1] === "/" && tokens[i]![2] === tag)) body += tokens[i++]![0];
    i++;
    return unescape(body);
  };
  const value = (): unknown => {
    const t = next();
    if (!t) throw new Error("plist: unexpected end");
    const [, close, tag, selfClose] = t;
    if (close) throw new Error(`plist: unexpected </${tag}>`);
    if (tag === "plist") { const v = value(); next(); return v; }
    if (tag === "dict") {
      const out: Record<string, unknown> = {};
      if (selfClose) return out;
      for (;;) {
        const k = next();
        if (!k || (k[1] === "/" && k[2] === "dict")) return out;
        if (k[2] !== "key") throw new Error("plist: dict entry without a key");
        out[text_("key")] = value();
      }
    }
    if (tag === "array") {
      const out: unknown[] = [];
      if (selfClose) return out;
      for (;;) {
        const save = i;
        const k = next();
        if (!k || (k[1] === "/" && k[2] === "array")) return out;
        i = save;
        out.push(value());
      }
    }
    if (tag === "string") return selfClose ? "" : text_("string");
    if (tag === "integer" || tag === "real") return Number(text_(tag!));
    if (tag === "true" || tag === "false") return tag === "true";
    throw new Error(`plist: unsupported <${tag}>`);
  };
  return value();
}

/** The foreground the theme's token rules give `scope`, by TextMate precedence. */
export function resolveScope(tokenColors: readonly unknown[], scope: string, ancestors: readonly string[] = []): string | undefined {
  let best: string | undefined;
  let bestLength = -1;
  for (const rule of tokenColors) {
    if (!isRecord(rule) || !isRecord(rule.settings) || typeof rule.settings.foreground !== "string") continue;
    const selectors = Array.isArray(rule.scope) ? rule.scope : typeof rule.scope === "string" ? rule.scope.split(",") : [];
    for (const selector of selectors) {
      if (typeof selector !== "string") continue;
      // Descendant selectors (`source keyword`) are matched on their last part.
      const last = selector.trim().split(/\s+/).pop() ?? "";
      if (!last) continue;
      if ((scope === last || scope.startsWith(last + ".")) && last.length >= bestLength) {
        best = rule.settings.foreground;
        bestLength = last.length;
      }
    }
  }
  return best;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A colour as `#rrggbb`, with any alpha composited over `page`; null when it is not a hex colour. */
export function normalizeHex(value: unknown, page?: string): string | null {
  if (typeof value !== "string") return null;
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
  if (!m) return null;
  let h = m[1]!.toLowerCase();
  if (h.length <= 4) h = [...h].map((c) => c + c).join("");
  const rgb = h.slice(0, 6);
  const alpha = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1;
  if (alpha >= 0.999) return "#" + rgb;
  if (!page) return null;
  const channel = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16);
  return "#" + [0, 2, 4].map((i) => Math.round(channel(rgb, i) * alpha + channel(page.slice(1), i) * (1 - alpha)).toString(16).padStart(2, "0")).join("");
}

/** Read the theme at `path`, following `include`, and resolve its colours. */
export function readTheme(files: ThemeFiles, path: string, declared: "light" | "dark"): ThemeColors {
  const { colors, tokens } = load(files, path, 0);
  const global = tokens.find((r) => isRecord(r) && r.scope === undefined);
  const globalSettings = isRecord(global) && isRecord(global.settings) ? global.settings : {};
  const defaults: ("page" | "ink")[] = [];
  let page = normalizeHex(colors["editor.background"]) ?? normalizeHex(globalSettings.background);
  if (!page) { page = VSCODE_DEFAULTS[declared].page; defaults.push("page"); }
  let ink = normalizeHex(colors["editor.foreground"], page) ?? normalizeHex(globalSettings.foreground, page);
  if (!ink) { ink = VSCODE_DEFAULTS[declared].ink; defaults.push("ink"); }
  const marks = Object.fromEntries(
    (Object.entries(SYNTAX_SLOTS) as [SyntaxSlot, string][]).map(([slot, scope]) => [slot, normalizeHex(resolveScope(tokens, scope), page)]),
  ) as Record<SyntaxSlot, string | null>;
  return { page, ink, comment: normalizeHex(resolveScope(tokens, COMMENT_SCOPE), page), marks, defaults };
}

function load(files: ThemeFiles, path: string, depth: number): { colors: Record<string, unknown>; tokens: unknown[] } {
  if (depth > 5) throw new Error(`include nested too deep at ${path}`);
  const text = files.read(path);
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
  const join = (rel: string) => normalizePath(dir + rel);
  if (/\.tmTheme$/i.test(path) || /^\s*<(\?xml|plist|!DOCTYPE)/.test(text)) {
    const plist = parsePlist(text);
    return { colors: {}, tokens: isRecord(plist) && Array.isArray(plist.settings) ? plist.settings : [] };
  }
  const theme = parseJsonc(text);
  if (!isRecord(theme)) throw new Error(`${path} is not a theme object`);
  const colors: Record<string, unknown> = {};
  const tokens: unknown[] = [];
  if (typeof theme.include === "string") {
    const base = load(files, join(theme.include), depth + 1);
    Object.assign(colors, base.colors);
    tokens.push(...base.tokens);
  }
  if (isRecord(theme.colors)) Object.assign(colors, theme.colors);
  if (Array.isArray(theme.tokenColors)) tokens.push(...theme.tokenColors);
  else if (typeof theme.tokenColors === "string") tokens.push(...load(files, join(theme.tokenColors), depth + 1).tokens);
  return { colors, tokens };
}

function normalizePath(p: string): string {
  const out: string[] = [];
  for (const part of p.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}
