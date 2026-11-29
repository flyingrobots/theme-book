#!/usr/bin/env bun
/**
 * Build the talk's data from the theme survey: for each of its 100 Marketplace themes, the workbench
 * colours, the colour of every token in one TypeScript sample, contrast in WCAG and APCA, colour-
 * vision simulations, and a colour-distance tree. Reads the survey's committed selection
 * (`scripts/benchmark/survey/data/vscode.json`) and the packages it pinned.
 *
 *   bun docs/talks/theme-survey/extract.ts --cache <dir with the survey's .vsix files>
 *
 * The packages are the ones `capture.ts --cache` downloaded; the Marketplace listing is queried
 * once more only for each extension's publish date. Writes `deck-data.json` beside this file.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { clampChroma, converter, differenceEuclidean, filterDeficiencyDeuter, filterDeficiencyProt, formatHex, wcagContrast } from "culori";
import { apcaContrastExact, parseCssColorExact } from "../../../src/audit";
import { loadTheme, normalizeHex, parseJsonc, resolveScope, type ThemeFiles } from "../../../scripts/benchmark/survey/theme-colors";

const ROOT = resolve(import.meta.dir, "..", "..", "..");
const cacheArg = process.argv.indexOf("--cache");
if (cacheArg < 0) { console.error("usage: extract.ts --cache <dir>"); process.exit(3); }
const CACHE = resolve(process.argv[cacheArg + 1]!);
const survey = JSON.parse(await Bun.file(join(ROOT, "scripts/benchmark/survey/data/vscode.json")).text());

// ---------------------------------------------------------------- the sample, tokenized by hand
// Each token: [text, category, TextMate scope]. Categories group scopes for the analysis; "plain" is
// unscoped text in the editor's foreground. Scopes follow the TypeScript grammar's naming, under
// `source.ts`; real tokenization adds meta scopes this sample leaves out.
type Tok = [string, string, string];
const T = (text: string, cat: string, scope: string): Tok => [text, cat, scope];
const sp = (n = 1): Tok => [" ".repeat(n), "space", ""];
const p = (text: string, scope = "punctuation.terminator.statement.ts"): Tok => [text, "punctuation", scope];
const SAMPLE: Tok[][] = [
  [T("// Load a user and greet them, at most 3 tries", "comment", "comment.line.double-slash.ts")],
  [T("import", "keyword", "keyword.control.import.ts"), sp(), p("{", "punctuation.definition.block.ts"), sp(), T("readFile", "variable", "variable.other.readwrite.alias.ts"), sp(), p("}", "punctuation.definition.block.ts"), sp(), T("from", "keyword", "keyword.control.from.ts"), sp(), T('"node:fs/promises"', "string", "string.quoted.double.ts"), p(";")],
  [],
  [T("const", "storage", "storage.type.ts"), sp(), T("RETRIES", "constant", "variable.other.constant.ts"), sp(), T("=", "operator", "keyword.operator.assignment.ts"), sp(), T("3", "number", "constant.numeric.decimal.ts"), p(",", "punctuation.separator.comma.ts"), sp(), T("VERBOSE", "constant", "variable.other.constant.ts"), sp(), T("=", "operator", "keyword.operator.assignment.ts"), sp(), T("false", "constant", "constant.language.boolean.false.ts"), p(";")],
  [],
  [T("interface", "storage", "storage.type.interface.ts"), sp(), T("User", "type", "entity.name.type.interface.ts"), sp(), p("{", "punctuation.definition.block.ts")],
  [sp(2), T("id", "property", "variable.object.property.ts"), T(":", "operator", "keyword.operator.type.annotation.ts"), sp(), T("number", "type", "support.type.primitive.ts"), p(";")],
  [sp(2), T("name", "property", "variable.object.property.ts"), T(":", "operator", "keyword.operator.type.annotation.ts"), sp(), T("string", "type", "support.type.primitive.ts"), p(";")],
  [sp(2), T("active", "property", "variable.object.property.ts"), T(":", "operator", "keyword.operator.type.annotation.ts"), sp(), T("boolean", "type", "support.type.primitive.ts"), p(";")],
  [p("}", "punctuation.definition.block.ts")],
  [],
  [T("export", "keyword", "keyword.control.export.ts"), sp(), T("async", "storage", "storage.modifier.async.ts"), sp(), T("function", "storage", "storage.type.function.ts"), sp(), T("greet", "function", "entity.name.function.ts"), p("(", "punctuation.definition.parameters.begin.ts"), T("id", "parameter", "variable.parameter.ts"), T(":", "operator", "keyword.operator.type.annotation.ts"), sp(), T("number", "type", "support.type.primitive.ts"), p(")", "punctuation.definition.parameters.end.ts"), T(":", "operator", "keyword.operator.type.annotation.ts"), sp(), T("Promise", "type", "entity.name.type.ts"), p("<", "punctuation.definition.typeparameters.begin.ts"), T("string", "type", "support.type.primitive.ts"), p(">", "punctuation.definition.typeparameters.end.ts"), sp(), p("{", "punctuation.definition.block.ts")],
  [sp(2), T("const", "storage", "storage.type.ts"), sp(), T("raw", "variable", "variable.other.constant.ts"), sp(), T("=", "operator", "keyword.operator.assignment.ts"), sp(), T("await", "keyword", "keyword.control.flow.ts"), sp(), T("readFile", "function", "entity.name.function.ts"), p("(", "meta.brace.round.ts"), T("`users/", "string", "string.template.ts"), T("${", "punctuation", "punctuation.definition.template-expression.begin.ts"), T("id", "variable", "variable.other.readwrite.ts"), T("}", "punctuation", "punctuation.definition.template-expression.end.ts"), T(".json`", "string", "string.template.ts"), p(",", "punctuation.separator.comma.ts"), sp(), T('"utf8"', "string", "string.quoted.double.ts"), p(")", "meta.brace.round.ts"), p(";")],
  [sp(2), T("const", "storage", "storage.type.ts"), sp(), T("user", "variable", "variable.other.constant.ts"), T(":", "operator", "keyword.operator.type.annotation.ts"), sp(), T("User", "type", "entity.name.type.ts"), sp(), T("=", "operator", "keyword.operator.assignment.ts"), sp(), T("JSON", "constant", "support.constant.json.ts"), p(".", "punctuation.accessor.ts"), T("parse", "function", "support.function.json.ts"), p("(", "meta.brace.round.ts"), T("raw", "variable", "variable.other.readwrite.ts"), p(")", "meta.brace.round.ts"), p(";")],
  [sp(2), T("if", "keyword", "keyword.control.conditional.ts"), sp(), p("(", "meta.brace.round.ts"), T("!", "operator", "keyword.operator.logical.ts"), T("user", "variable", "variable.other.object.ts"), p(".", "punctuation.accessor.ts"), T("active", "property", "variable.other.property.ts"), p(")", "meta.brace.round.ts"), sp(), p("{", "punctuation.definition.block.ts")],
  [sp(4), T("throw", "keyword", "keyword.control.trycatch.ts"), sp(), T("new", "keyword", "keyword.operator.new.ts"), sp(), T("Error", "type", "entity.name.type.ts"), p("(", "meta.brace.round.ts"), T('"inactive user"', "string", "string.quoted.double.ts"), p(")", "meta.brace.round.ts"), p(";")],
  [sp(2), p("}", "punctuation.definition.block.ts")],
  [sp(2), T("return", "keyword", "keyword.control.flow.ts"), sp(), T("`Hello, ", "string", "string.template.ts"), T("${", "punctuation", "punctuation.definition.template-expression.begin.ts"), T("user", "variable", "variable.other.object.ts"), p(".", "punctuation.accessor.ts"), T("name", "property", "variable.other.property.ts"), T("}", "punctuation", "punctuation.definition.template-expression.end.ts"), T("!`", "string", "string.template.ts"), p(";"), sp(), T("// 42 ways to say hi", "comment", "comment.line.double-slash.ts")],
  [p("}", "punctuation.definition.block.ts")],
];
const ANCESTORS = ["source.ts"];

/** One representative scope per category, for the per-category measures. */
const CATEGORY_SCOPE: Record<string, string> = {
  keyword: "keyword.control.flow.ts", storage: "storage.type.ts", string: "string.quoted.double.ts",
  function: "entity.name.function.ts", type: "entity.name.type.interface.ts", variable: "variable.other.readwrite.ts",
  parameter: "variable.parameter.ts", property: "variable.other.property.ts", number: "constant.numeric.decimal.ts",
  constant: "constant.language.boolean.false.ts", comment: "comment.line.double-slash.ts",
  operator: "keyword.operator.assignment.ts", punctuation: "punctuation.terminator.statement.ts",
};
/** The categories counted as syntax accents (colour choices beyond plain text). */
const ACCENTS = ["keyword", "storage", "string", "function", "type", "number", "constant", "property"];

const UI_KEYS: Record<string, string> = {
  activityBar: "activityBar.background", sideBar: "sideBar.background", tabs: "editorGroupHeader.tabsBackground",
  statusBar: "statusBar.background", lineHighlight: "editor.lineHighlightBackground", selection: "editor.selectionBackground",
  findMatch: "editor.findMatchBackground", findHighlight: "editor.findMatchHighlightBackground",
  lineNumber: "editorLineNumber.foreground", lineNumberActive: "editorLineNumber.activeForeground",
  error: "editorError.foreground", warning: "editorWarning.foreground",
  diffInserted: "diffEditor.insertedTextBackground", diffRemoved: "diffEditor.removedTextBackground",
};

/**
 * What VS Code shows for a key a theme leaves unset, at release 1.148.0: the registry defaults in
 * src/vs/editor/common/core/editorColorRegistry.ts (line numbers) and
 * src/vs/platform/theme/common/colors/editorColors.ts (error and warning squiggles).
 */
const UI_DEFAULTS: Record<"dark" | "light", Record<string, string>> = {
  dark: { lineNumber: "#858585", error: "#f14c4c", warning: "#cca700" },
  light: { lineNumber: "#237893", error: "#e51400", warning: "#bf8803" },
};

/**
 * Extensions whose installs are not a choice of theme: the theme arrives with a tool or a pack.
 * Read from each package's own manifest (categories beyond Themes), except cpptools-themes, which
 * the C/C++ Extension Pack (ms-vscode.cpptools-extension-pack) lists in its extensionPack.
 */
const PACK_MEMBERS: Record<string, string> = {
  "ms-vscode.cpptools-themes": "installed by the C/C++ Extension Pack",
};

// ---------------------------------------------------------------- colour helpers
const oklch = converter("oklch");
const oklab = converter("oklab");
const dist = differenceEuclidean("oklab");
const deutan = filterDeficiencyDeuter(1), protan = filterDeficiencyProt(1);
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const lch = (hex: string) => { const c = oklch(hex)!; return { l: r4(c.l), c: r4(c.c), h: r4(c.h ?? 0) }; };
const apca = (text: string, bg: string) => {
  const t = parseCssColorExact(text), b = parseCssColorExact(bg);
  return t.ok && b.ok ? r4(Math.abs(apcaContrastExact(t.rgb, b.rgb))) : null;
};
const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

function packageFiles(vsixPath: string): ThemeFiles {
  const members = new TextDecoder().decode(Bun.spawnSync(["unzip", "-Z1", vsixPath]).stdout).split("\n").filter(Boolean);
  return {
    read(path) {
      const want = "extension/" + path.split("/").filter((x) => x && x !== ".").join("/");
      const member = members.find((m) => m === want) ?? members.find((m) => m.toLowerCase() === want.toLowerCase());
      if (!member) throw new Error(`no ${want} in ${vsixPath}`);
      return new TextDecoder().decode(Bun.spawnSync(["unzip", "-p", vsixPath, member.replace(/[[\]*?\\]/g, "\\$&")]).stdout).replace(/^\uFEFF/, "");
    },
  };
}

// ---------------------------------------------------------------- publish dates
async function publishDates(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let page = 1; page <= 4; page++) {
    const body = { filters: [{ criteria: [{ filterType: 8, value: "Microsoft.VisualStudio.Code" }, { filterType: 5, value: "Themes" }, { filterType: 12, value: "4096" }], pageNumber: page, pageSize: 100, sortBy: 4, sortOrder: 0 }], flags: 914 };
    const r = await fetch("https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery", {
      method: "POST", body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", Accept: "application/json;api-version=7.2-preview.1", "User-Agent": "theme-book-survey" },
    });
    if (!r.ok) throw new Error(`marketplace ${r.status}`);
    for (const e of ((await r.json()) as any).results[0].extensions) out.set(`${e.publisher.publisherName}.${e.extensionName}`, e.publishedDate);
  }
  return out;
}

// ---------------------------------------------------------------- per theme
const dates = await publishDates();
const themes: any[] = [];
for (const t of survey.themes) {
  const vsix = join(CACHE, `${t.extension}-${t.version}.vsix`);
  const { colors, tokens } = loadTheme(packageFiles(vsix), t.path.replace(/^\.?\//, ""));
  const page: string = t.page, ink: string = t.ink;
  const color = (scope: string) => (scope ? normalizeHex(resolveScope(tokens, scope, ANCESTORS), page) : null) ?? ink;
  const ui: Record<string, string | null> = {};
  const uiDefaulted: string[] = [];
  for (const [k, key] of Object.entries(UI_KEYS)) {
    ui[k] = normalizeHex(colors[key], page);
    const d = UI_DEFAULTS[t.polarity as "dark" | "light"][k];
    if (!ui[k] && d) { ui[k] = d; uiDefaulted.push(k); }
  }
  const cats: Record<string, any> = {};
  for (const [cat, scope] of Object.entries(CATEGORY_SCOPE)) {
    const hex = color(scope);
    cats[cat] = { hex, ...lch(hex), lc: apca(hex, page), wcag: r4(wcagContrast(hex, page)) };
  }
  const sample = SAMPLE.map((line) => line.map(([text, cat, scope]) => [text, cat, cat === "space" ? null : color(scope)]));
  // Colour-vision simulation: the distinct accent colours, and which pairs collapse (OKLab < 0.05).
  const accents = [...new Set(ACCENTS.map((c) => cats[c].hex))].filter((h) => dist(h, ink) >= 0.02);
  const collapse = (f: (c: any) => any) => {
    const sim = accents.map((h) => formatHex(f(h))!);
    const pairs: [string, string][] = [];
    for (let i = 0; i < accents.length; i++) for (let j = i + 1; j < accents.length; j++) if (dist(sim[i]!, sim[j]!) < 0.05) pairs.push([accents[i]!, accents[j]!]);
    return { colors: sim, pairs };
  };
  const cvd = { normal: collapse((h) => h), deutan: collapse(deutan), protan: collapse(protan) };
  const errorHex = ui.error, stringHex = cats.string.hex;
  const accentHues = ACCENTS.map((c) => cats[c]).filter((c) => c.c >= 0.03);
  const warmth = accentHues.length ? r4(accentHues.reduce((s, c) => s + c.c * Math.cos(((c.h - 70) * Math.PI) / 180), 0) / accentHues.reduce((s, c) => s + c.c, 0)) : 0;
  themes.push({
    rank: t.rank, name: t.theme, extension: t.extension, installs: t.installs, published: dates.get(t.extension) ?? null,
    license: t.license, polarity: t.polarity, page, ink, comment: cats.comment.hex,
    pageLch: lch(page), inkLch: lch(ink), inkLc: apca(ink, page), inkWcag: r4(wcagContrast(ink, page)),
    commentLc: cats.comment.lc, commentWcag: cats.comment.wcag,
    lineNumberLc: ui.lineNumber ? apca(ui.lineNumber, page) : null,
    ui, uiDefaulted, uiL: Object.fromEntries(Object.entries(ui).map(([k, v]) => [k, v ? lch(v).l : null])),
    cats, sample, cvd,
    accentChroma: r4(accentHues.reduce((s, c) => s + c.c, 0) / Math.max(1, accentHues.length)),
    warmth,
    errorStringHueGap: errorHex && cats.string.c >= 0.05 && lch(errorHex).c >= 0.05 ? r4(hueGap(lch(errorHex).h, cats.string.h)) : null,
  });
}

// semanticTokenColors and semanticHighlighting live at the top level of a theme file, which loadTheme
// does not return; read them directly.
for (const th of themes) {
  const t = survey.themes.find((x: any) => x.extension === th.extension && x.polarity === th.polarity);
  const files = packageFiles(join(CACHE, `${t.extension}-${t.version}.vsix`));
  let raw: any = {};
  try { raw = parseJsonc(files.read(t.path.replace(/^\.?\//, ""))); } catch { raw = {}; } // a .tmTheme has neither key
  const manifest = JSON.parse(files.read("package.json"));
  const tooling = (manifest.categories ?? []).filter((c: string) => c !== "Themes" && c !== "Other");
  th.bundled = PACK_MEMBERS[th.extension] ?? (tooling.length ? `ships inside an extension that is also ${tooling.join(", ")}` : null);
  th.installsShared = survey.themes.filter((x: any) => x.extension === th.extension).length > 1;
  th.semantic = { semanticHighlighting: raw.semanticHighlighting === true, semanticTokenColors: !!raw.semanticTokenColors && Object.keys(raw.semanticTokenColors).length > 0 };
}

// ---------------------------------------------------------------- medians ("the average theme")
function medianHex(hexes: string[]): string {
  const labs = hexes.map((h) => oklab(h)!);
  const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
  return formatHex({ mode: "oklab", l: med(labs.map((c) => c.l)), a: med(labs.map((c) => c.a)), b: med(labs.map((c) => c.b)) })!;
}
const average: Record<string, any> = {};
for (const pol of ["dark", "light"]) {
  const set = themes.filter((t) => t.polarity === pol);
  const cat: Record<string, string> = {};
  for (const c of Object.keys(CATEGORY_SCOPE)) cat[c] = medianHex(set.map((t) => t.cats[c].hex));
  average[pol] = { page: medianHex(set.map((t) => t.page)), ink: medianHex(set.map((t) => t.ink)), cats: cat };
}

// ---------------------------------------------------------------- colour-distance tree (average linkage)
function tree(set: any[]) {
  const key = ["comment", ...ACCENTS];
  const vec = (t: any) => [t.page, t.ink, ...key.map((k) => t.cats[k].hex)].flatMap((h) => { const c = oklab(h)!; return [c.l, c.a, c.b]; });
  const vs = set.map(vec);
  const d = (a: number[], b: number[]) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]!) ** 2, 0) / (a.length / 3));
  let clusters: { node: any; members: number[] }[] = set.map((t, i) => ({ node: { name: t.name, extension: t.extension, rank: t.rank, height: 0 }, members: [i] }));
  while (clusters.length > 1) {
    let best = [0, 1], bestD = Infinity;
    for (let i = 0; i < clusters.length; i++) for (let j = i + 1; j < clusters.length; j++) {
      let s = 0;
      for (const a of clusters[i]!.members) for (const b of clusters[j]!.members) s += d(vs[a]!, vs[b]!);
      const avg = s / (clusters[i]!.members.length * clusters[j]!.members.length);
      if (avg < bestD) { bestD = avg; best = [i, j]; }
    }
    const [i, j] = best as [number, number];
    const merged = { node: { height: r4(bestD), children: [clusters[i]!.node, clusters[j]!.node] }, members: [...clusters[i]!.members, ...clusters[j]!.members] };
    clusters = clusters.filter((_, k) => k !== i && k !== j);
    clusters.push(merged);
  }
  return clusters[0]!.node;
}

// ---------------------------------------------------------------- VS Code's built-in themes (a reference, not ranked)
const DEFAULTS_DIR = join(import.meta.dir, "vscode-defaults");
const localFiles: ThemeFiles = { read: (path) => readFileSync(join(DEFAULTS_DIR, path), "utf8") };
const BUILTINS = [
  { name: "Dark 2026", file: "2026-dark.json", polarity: "dark", note: "the default dark theme at 1.148.0" },
  { name: "Light 2026", file: "2026-light.json", polarity: "light", note: "the default light theme at 1.148.0" },
  { name: "Dark Modern", file: "dark_modern.json", polarity: "dark", note: "the previous default" },
  { name: "Light Modern", file: "light_modern.json", polarity: "light", note: "the previous default" },
  { name: "Dark+", file: "dark_plus.json", polarity: "dark", note: "the default before Modern" },
  { name: "Light+", file: "light_plus.json", polarity: "light", note: "the default before Modern" },
] as const;
const builtins = BUILTINS.map((b) => {
  const { colors, tokens } = loadTheme(localFiles, b.file);
  const page = normalizeHex(colors["editor.background"])!, ink = normalizeHex(colors["editor.foreground"], page)!;
  const color = (scope: string) => normalizeHex(resolveScope(tokens, scope, ANCESTORS), page) ?? ink;
  const lineNumber = normalizeHex(colors["editorLineNumber.foreground"], page) ?? UI_DEFAULTS[b.polarity].lineNumber;
  const comment = color(CATEGORY_SCOPE.comment!);
  const accents = [...new Set(ACCENTS.map((c) => color(CATEGORY_SCOPE[c]!)))].filter((h) => dist(h, ink) >= 0.02);
  const merged = (f: (c: any) => any) => { const sim = accents.map((h) => formatHex(f(h))!); let n = 0; for (let i = 0; i < sim.length; i++) for (let j = i + 1; j < sim.length; j++) if (dist(sim[i]!, sim[j]!) < 0.05) n++; return n; };
  return {
    name: b.name, note: b.note, polarity: b.polarity, page, ink, comment, lineNumber,
    pageLch: lch(page), inkLc: apca(ink, page), commentLc: apca(comment, page), lineNumberLc: apca(lineNumber, page),
    cats: Object.fromEntries(Object.entries(CATEGORY_SCOPE).map(([c, sc]) => [c, color(sc)])),
    merges: { normal: merged((h) => h), deutan: merged(deutan), protan: merged(protan) },
  };
});

// ---------------------------------------------------------------- a worked repair (the live talk's payoff)
/**
 * One theme's comment colour, moved to the theme model's muted-ink floor (4.5:1 in WCAG 2 and Lc 60 in
 * APCA on the page) while staying quieter than body text (hierarchy H1). The search is the one
 * theme-book's derived moods use (nearestPassing in src/derived.ts): step OKLCH lightness away from
 * the colour, nearest first, holding hue and chroma, with chroma reduced only to stay in sRGB. A
 * worked example of the proposed model, not output of theme-book's CLI.
 */
const REPAIR_THEME = "Dracula Theme";
const repair = (() => {
  const t = themes.find((x) => x.name === REPAIR_THEME && x.polarity === "dark")!;
  const pass = (h: string) => wcagContrast(h, t.page) >= 4.5 && apca(h, t.page)! >= 60 && apca(h, t.page)! < t.inkLc;
  const c = oklch(t.comment)!;
  let fixed = t.comment;
  outer: for (let d = 0.01; d <= 1; d += 0.01) for (const l of [c.l - d, c.l + d]) {
    if (l <= 0.02 || l >= 0.99) continue;
    const cand = formatHex(clampChroma({ mode: "oklch", l, c: c.c, h: c.h }, "oklch"))!;
    if (pass(cand)) { fixed = cand; break outer; }
  }
  const before = { hex: t.comment, ...lch(t.comment), lc: apca(t.comment, t.page), wcag: r4(wcagContrast(t.comment, t.page)) };
  const after = { hex: fixed, ...lch(fixed), lc: apca(fixed, t.page), wcag: r4(wcagContrast(fixed, t.page)) };
  return {
    theme: t.name, rank: t.rank, page: t.page, ink: t.ink, inkLc: t.inkLc, before, after,
    sample: t.sample.map((line: any[]) => line.map(([text, cat, hex]: any[]) => [text, cat, cat === "comment" ? fixed : hex])),
    unchanged: ACCENTS.length + 2,
  };
})();

const extensions = new Map<string, number>();
for (const t of themes) extensions.set(t.extension, t.installs);

writeFileSync(join(import.meta.dir, "deck-data.json"), JSON.stringify({
  captured_at: survey.captured_at,
  source: "flyingrobots/theme-book scripts/benchmark/survey/data/vscode.json (selection) and the Marketplace packages it pinned",
  sampleNote: "A 20-line TypeScript sample, tokenized by hand into TextMate scopes under source.ts; real tokenization adds meta scopes.",
  categories: Object.keys(CATEGORY_SCOPE), accents: ACCENTS, categoryScope: CATEGORY_SCOPE,
  sample: SAMPLE.map((line) => line.map(([text, cat]) => [text, cat])),
  // Radix Colors' light-to-dark move per step, as the survey measured it (the moves slide).
  radixSteps: JSON.parse(await Bun.file(join(ROOT, "scripts/benchmark/survey/data/summary.json")).text()).radix.steps,
  vscodeRelease: "1.148.0", builtins, repair,
  installNote: "Installs are per extension. An extension that ships a light and a dark theme credits its whole count to both; sums below count each extension once.",
  extensionCount: extensions.size, extensionInstalls: [...extensions.values()].reduce((a, b) => a + b, 0),
  themes, average, tree: { dark: tree(themes.filter((t) => t.polarity === "dark")), light: tree(themes.filter((t) => t.polarity === "light")) },
}) + "\n");
console.log(`wrote ${themes.length} themes`);
