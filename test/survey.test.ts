import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { normalizeHex, parseJsonc, parsePlist, readTheme, resolveScope, type ThemeFiles } from "../scripts/benchmark/survey/theme-colors";
import { measureMode } from "../scripts/benchmark/survey/measure";
import { buildSummary } from "../scripts/benchmark/survey/report";

// The theme survey (flyingrobots/theme-book#61): real themes, each mode measured on its own.

const DATA = resolve(import.meta.dir, "..", "scripts", "benchmark", "survey", "data");
const data = (name: string): any => JSON.parse(readFileSync(join(DATA, name), "utf8"));
const files = (map: Record<string, string>): ThemeFiles => ({
  read(path) {
    const text = map[path];
    if (text === undefined) throw new Error(`no file ${path}`);
    return text;
  },
});

describe("reading a VS Code theme", () => {
  test("JSON with comments and trailing commas parses as VS Code reads it", () => {
    expect(parseJsonc(`{ // a comment\n "a": "x // not a comment", /* block */ "b": [1, 2,], }`)).toEqual({ a: "x // not a comment", b: [1, 2] });
  });

  test("a .tmTheme plist parses into plain values", () => {
    const plist = `<?xml version="1.0"?><plist version="1.0"><dict><key>settings</key><array>
      <dict><key>settings</key><dict><key>background</key><string>#FFFFFF</string><key>foreground</key><string>#333333</string></dict></dict>
      <dict><key>scope</key><string>keyword</string><key>settings</key><dict><key>foreground</key><string>#AA0000</string></dict></dict>
    </array><key>name</key><string>A &amp; B</string></dict></plist>`;
    expect(parsePlist(plist)).toEqual({
      settings: [{ settings: { background: "#FFFFFF", foreground: "#333333" } }, { scope: "keyword", settings: { foreground: "#AA0000" } }],
      name: "A & B",
    });
  });

  test("the longest matching scope wins, and a later rule wins a tie", () => {
    const rules = [
      { scope: "keyword", settings: { foreground: "#111111" } },
      { scope: ["string", "keyword.control"], settings: { foreground: "#222222" } },
      { scope: "source keyword.control.flow", settings: { foreground: "#333333" } },
      { scope: "keyword.control, storage", settings: { foreground: "#444444" } },
    ];
    expect(resolveScope(rules, "keyword.control")).toBe("#444444");
    expect(resolveScope(rules, "keyword.operator")).toBe("#111111");
    // A qualified selector applies only when its ancestors are on the scope stack.
    expect(resolveScope(rules, "keyword.control.flow.js")).toBe("#444444");
    expect(resolveScope(rules, "keyword.control.flow.js", ["source.js"])).toBe("#333333");
    expect(resolveScope(rules, "comment")).toBeUndefined();
  });

  test("a qualified rule never applies to a bare scope, however late it comes", () => {
    const rules = [
      { scope: "string", settings: { foreground: "#ff0000" } },
      { scope: "markup.inline.raw string", settings: { foreground: "#0000ff" } },
      { scope: "source.python keyword.control", settings: { foreground: "#00ff00" } },
      { scope: "keyword.control", settings: { foreground: "#111111" } },
    ];
    expect(resolveScope(rules, "string.quoted.double")).toBe("#ff0000");
    expect(resolveScope(rules, "string.quoted.double", ["markup.inline.raw.md"])).toBe("#0000ff");
    expect(resolveScope(rules, "keyword.control")).toBe("#111111");
  });

  test("a trailing comma is removed only outside a string", () => {
    expect(parseJsonc(`{"include": "base,].json", "a": [1,], }`)).toEqual({ include: "base,].json", a: [1] });
  });

  test("unscoped settings merge in rule order, later properties over earlier ones", () => {
    const theme = readTheme(files({ "t.tmTheme": `<plist><dict><key>settings</key><array>
      <dict><key>settings</key><dict><key>background</key><string>#ffffff</string><key>foreground</key><string>#000000</string></dict></dict>
      <dict><key>settings</key><dict><key>foreground</key><string>#aa0000</string></dict></dict>
    </array></dict></plist>` }), "t.tmTheme", "dark");
    expect({ page: theme.page, ink: theme.ink }).toEqual({ page: "#ffffff", ink: "#aa0000" });
  });

  test("an included theme's unscoped settings are overridden by the including theme's", () => {
    const theme = readTheme(files({
      "base.json": JSON.stringify({ tokenColors: [{ settings: { background: "#111111", foreground: "#eeeeee" } }] }),
      "child.json": JSON.stringify({ include: "./base.json", tokenColors: [{ settings: { background: "#ffffff" } }] }),
    }), "child.json", "dark");
    expect({ page: theme.page, ink: theme.ink }).toEqual({ page: "#ffffff", ink: "#eeeeee" });
  });

  test("a legacy JSON theme's top-level settings array is read like a plist's", () => {
    const theme = readTheme(files({ "t.json": JSON.stringify({ settings: [
      { settings: { background: "#ffffff", foreground: "#000000" } },
      { scope: "keyword", settings: { foreground: "#ff0000" } },
    ] }) }), "t.json", "dark");
    expect({ page: theme.page, ink: theme.ink, keyword: theme.marks.keyword, defaults: theme.defaults }).toEqual({ page: "#ffffff", ink: "#000000", keyword: "#ff0000", defaults: [] });
  });

  test("short and alpha hex colours become #rrggbb, alpha composited over the page", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex("#000000ff")).toBe("#000000");
    expect(normalizeHex("#ffffff80", "#000000")).toBe("#808080");
    expect(normalizeHex("#ffffff80")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
  });

  test("include is followed, and the including theme overrides what it includes", () => {
    const theme = readTheme(files({
      "themes/base.json": JSON.stringify({ colors: { "editor.background": "#101010", "editor.foreground": "#eeeeee" }, tokenColors: [{ scope: "keyword", settings: { foreground: "#ff0000" } }] }),
      "themes/child.json": JSON.stringify({ include: "./base.json", colors: { "editor.foreground": "#dddddd" }, tokenColors: [{ scope: "string", settings: { foreground: "#00ff00" } }] }),
    }), "themes/child.json", "dark");
    expect({ page: theme.page, ink: theme.ink, keyword: theme.marks.keyword, string: theme.marks.string }).toEqual({ page: "#101010", ink: "#dddddd", keyword: "#ff0000", string: "#00ff00" });
  });

  test("a theme that sets no editor colours gets VS Code's defaults, and says so", () => {
    const theme = readTheme(files({ "t.json": JSON.stringify({ tokenColors: [] }) }), "t.json", "dark");
    expect({ page: theme.page, ink: theme.ink, defaults: theme.defaults }).toEqual({ page: "#1e1e1e", ink: "#d4d4d4", defaults: ["page", "ink"] });
  });
});

describe("measuring a mode", () => {
  test("black ink on a white page measures 21:1, and marks equal to the ink are not counted", () => {
    const m = measureMode({ name: "t", polarity: "light", page: "#ffffff", ink: "#000000", comment: null, marks: ["#000000", "#0000ff", "#0000ff", "#ff0000", "#008000"] });
    expect({ inkOnPage: m.inkOnPage, marks: m.marks }).toEqual({ inkOnPage: 21, marks: 3 });
  });
});

describe("measuring a mode, in APCA as well as WCAG", () => {
  test("APCA is measured beside WCAG, and tells the two polarities apart where WCAG does not", () => {
    const light = measureMode({ name: "l", polarity: "light", page: "#ffffff", ink: "#000000", comment: null, marks: [] });
    const dark = measureMode({ name: "d", polarity: "dark", page: "#000000", ink: "#ffffff", comment: null, marks: [] });
    expect([light.inkOnPage, dark.inkOnPage]).toEqual([21, 21]);
    expect(light.inkLc).toBeGreaterThan(100);
    expect(dark.inkLc).toBeGreaterThan(100);
    expect(light.inkLc).not.toBe(dark.inkLc);
  });

  test("the summary counts the accent and ink rules in APCA too", () => {
    const rules = (buildSummary(DATA) as any).vscode.light.rules.map((r: { rule: string }) => r.rule);
    expect(rules).toContain("every accent clears APCA Lc 45 on the page");
    expect(rules).toContain("ink clears APCA Lc 60 on the page");
    expect(rules).toContain("ink out-contrasts every accent in APCA");
  });
});

describe("the survey data", () => {
  const vscode = existsSync(join(DATA, "vscode.json")) ? data("vscode.json") : { themes: [] };
  const base16 = existsSync(join(DATA, "base16.json")) ? data("base16.json") : { schemes: [] };
  const flexoki = existsSync(join(DATA, "flexoki.json")) ? data("flexoki.json") : {};
  const radix = existsSync(join(DATA, "radix.json")) ? data("radix.json") : {};

  test("the Marketplace set holds 50 light and 50 dark themes, at most one per extension per polarity", () => {
    const by = (p: string) => vscode.themes.filter((t: any) => t.polarity === p);
    expect([by("light").length, by("dark").length]).toEqual([50, 50]);
    for (const p of ["light", "dark"]) {
      const exts = by(p).map((t: any) => t.extension);
      expect(new Set(exts).size).toBe(exts.length);
    }
  });

  test("every record names its source, version and licence", () => {
    const records = [
      ...vscode.themes.map((t: any) => ({ source: t.extension, version: t.version, license: t.license })),
      ...base16.schemes.map((s: any) => ({ source: s.file, version: base16.commit, license: base16.license })),
      ...["light", "dark"].map((m) => ({ source: flexoki[m]?.file, version: flexoki.commit, license: flexoki.license })),
      ...Object.keys(radix.light ?? {}).map((n) => ({ source: `${radix.source}#${n}`, version: radix.commit, license: radix.license })),
    ];
    expect(Object.keys(radix.light ?? {}).length).toBeGreaterThan(20);
    expect(records.length).toBeGreaterThan(300);
    for (const r of records) for (const k of ["source", "version", "license"]) expect(typeof r[k] === "string" && r[k].length > 0, `${r.source} ${k}`).toBe(true);
  });

  test("summary.json is what the committed data measures, exactly", () => {
    expect(JSON.stringify(buildSummary(DATA), null, 2) + "\n").toBe(readFileSync(join(DATA, "summary.json"), "utf8"));
  });
});
