import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkRecord } from "parley-vous/write";
import { ROLES } from "../src/roles";
import { decideRole, keywordRole } from "../src/map/decide";
import { DialectError, readDialect, type LoadedDialect } from "../src/map/dialect";
import { resolveValue } from "../src/map/resolve";
import { buildTokenMap, serializeTokenMap, type MapOutcome, type MapWarning, type TokenMap } from "../src/map/token-map";
import { parseTokensFromText } from "../src/audit";

// `theme-book map`'s core (flyingrobots/theme-book#46, ADR 0001 stage 1): a stylesheet and its
// dialects in, a token map and its warnings out. The CLI's lines are tested in map-cli.test.ts.

const ROOT = resolve(import.meta.dir, "..");
const EXAMPLES = join(ROOT, "schemas", "examples");
const FIX = join(ROOT, "test", "fixtures", "map");
const TOKEN_MAP_SCHEMA = JSON.parse(readFileSync(join(ROOT, "schemas", "theme-book.token-map.schema.json"), "utf8"));

const bytes = (path: string) => new Uint8Array(readFileSync(path));
const css = (text: string) => new TextEncoder().encode(text);
const dialectFile = (path: string): LoadedDialect => readDialect(bytes(path), path);
const dialectOf = (value: Record<string, unknown>): LoadedDialect =>
  readDialect(css(JSON.stringify({ _schema: { id: "theme-book.dialect", version: "1.0.0" }, ...value })), "inline");

const EXAMPLE_DIALECT = () => dialectFile(join(EXAMPLES, "dialect.example.json"));
const TEST_DIALECT = () => dialectFile(join(FIX, "test-dialect.json"));

function map(text: string, named: LoadedDialect[] = [], shipped: LoadedDialect[] = []): MapOutcome {
  return buildTokenMap({ bytes: css(text), path: "in.css", named, shipped });
}

/** The token map of an outcome that must succeed, checked against its schema. */
function ok(outcome: MapOutcome): { tokenMap: TokenMap; warnings: readonly MapWarning[] } {
  if (!outcome.ok) throw new Error(`expected a token map, got ${JSON.stringify(outcome.refusal)}`);
  const checked = checkRecord(JSON.parse(serializeTokenMap(outcome.tokenMap)), TOKEN_MAP_SCHEMA);
  expect(checked.ok ? [] : checked.errors, "the token map validates against theme-book.token-map").toEqual([]);
  return outcome;
}

const tokenNamed = (m: TokenMap, name: string) => m.tokens.find((t) => t.name === name);
const codes = (ws: readonly MapWarning[], code: MapWarning["code"]) => ws.filter((w) => w.code === code);

describe("the roles", () => {
  test("theme-book's role list is the one the token map format accepts", () => {
    // Oracle: the schema written for flyingrobots/theme-book#44 from ADR 0001, Table 6.
    expect([...ROLES]).toEqual(TOKEN_MAP_SCHEMA.properties.tokens.items.properties.roles.items.properties.role.enum);
  });
});

describe("golden: one theme in two vocabularies", () => {
  test("the notes vocabulary, with the example dialect, gives the example token map less its approval edit", () => {
    // Oracle: schemas/examples/token-map.example.json, written by hand for #44 to describe this
    // stylesheet and dialect. It records `--c1` as given a role in approval (`edit`), which `map`
    // never does, and lists `--text-on-accent` out of stylesheet order; the token map's schema says
    // tokens are in stylesheet order, and `--text-on-accent` is declared first, in `body`.
    const expected = JSON.parse(readFileSync(join(EXAMPLES, "token-map.example.json"), "utf8"));
    const c1 = expected.tokens.find((t: { name: string }) => t.name === "--c1");
    c1.roles = [];
    const onAccent = expected.tokens.findIndex((t: { name: string }) => t.name === "--text-on-accent");
    expected.tokens.unshift(...expected.tokens.splice(onAccent, 1));

    const outcome = ok(buildTokenMap({
      bytes: bytes(join(EXAMPLES, "stylesheet.example.css")),
      path: "stylesheet.example.css",
      named: [EXAMPLE_DIALECT()],
      shipped: [],
    }));
    expect(JSON.parse(serializeTokenMap(outcome.tokenMap))).toEqual(expected);
  });

  test("the plain vocabulary, with no dialect, is mapped by the keyword ladder", () => {
    // Oracle: test/fixtures/map/plain.map.json, written by hand from the ladder's rungs and the
    // default mode rules (docs/topics/cli/README.md, map).
    const expected = JSON.parse(readFileSync(join(FIX, "plain.map.json"), "utf8"));
    const outcome = ok(buildTokenMap({ bytes: bytes(join(FIX, "plain.css")), path: "plain.css", named: [], shipped: [] }));
    expect(JSON.parse(serializeTokenMap(outcome.tokenMap))).toEqual(expected);
  });

  test("the plain vocabulary's warnings: --radius unresolved, --c1 unmapped, the 28 roles it does not fill", () => {
    const outcome = ok(buildTokenMap({ bytes: bytes(join(FIX, "plain.css")), path: "plain.css", named: [], shipped: [] }));
    const filled = new Set(["tb.page", "tb.page.ink", "tb.action", "tb.action.ink"]);
    // Token warnings come in stylesheet order (--c1 is declared before --radius), then the roles in ROLES order.
    expect(outcome.warnings).toEqual([
      { code: "token.unmapped", token: "--c1", unlistable: false },
      { code: "token.unresolved", token: "--radius", failures: [{ mode: "light", reason: "not-a-colour" }, { mode: "dark", reason: "not-a-colour" }] },
      ...ROLES.filter((r) => !filled.has(r)).map((role) => ({ code: "role.unfilled" as const, role })),
    ]);
  });
});

describe("determinism", () => {
  test("the same stylesheet and dialects give a byte-identical token map on two runs", () => {
    const run = () => {
      const outcome = ok(buildTokenMap({
        bytes: bytes(join(EXAMPLES, "stylesheet.example.css")),
        path: "stylesheet.example.css",
        named: [EXAMPLE_DIALECT(), TEST_DIALECT()],
        shipped: [],
      }));
      return serializeTokenMap(outcome.tokenMap);
    };
    const first = run();
    expect(first.length).toBeGreaterThan(0);
    expect(run()).toBe(first);
  });

  test("the token map records the SHA-256 of the stylesheet's exact bytes and of each dialect's file", () => {
    const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
    const { tokenMap } = ok(buildTokenMap({
      bytes: bytes(join(EXAMPLES, "stylesheet.example.css")),
      path: "stylesheet.example.css",
      named: [EXAMPLE_DIALECT(), TEST_DIALECT()],
      shipped: [],
    }));
    expect(tokenMap.stylesheet.sha256).toBe(sha(join(EXAMPLES, "stylesheet.example.css")));
    expect(tokenMap.dialects).toEqual([
      { name: "my-notes", sha256: sha(join(EXAMPLES, "dialect.example.json")) },
      { name: "tb-test", sha256: sha(join(FIX, "test-dialect.json")) },
    ]);
  });
});

describe("the role decision's order", () => {
  const SHEET = ":root { --c1: #3b7f8a; }";
  const charts2 = () => dialectOf({ name: "charts-two", names: { "--c1": "tb.chart.2" } });

  test("a dialect named first wins over one named after it for the same token", () => {
    const testFirst = ok(map(SHEET, [TEST_DIALECT(), charts2()])).tokenMap;
    const twoFirst = ok(map(SHEET, [charts2(), TEST_DIALECT()])).tokenMap;
    expect(tokenNamed(testFirst, "--c1")!.roles).toEqual([{ role: "tb.chart.1", decided_by: { kind: "dialect", dialect: "tb-test", rule: "--c1" } }]);
    expect(tokenNamed(twoFirst, "--c1")!.roles).toEqual([{ role: "tb.chart.2", decided_by: { kind: "dialect", dialect: "charts-two", rule: "--c1" } }]);
  });

  test("a later dialect's exact name does not beat an earlier dialect's pattern", () => {
    const later = dialectOf({ name: "later", names: { "--series-3": "tb.chart.5" } });
    const { tokenMap } = ok(map(":root { --series-3: #3b7f8a; }", [TEST_DIALECT(), later]));
    expect(tokenNamed(tokenMap, "--series-3")!.roles).toEqual([{ role: "tb.chart.3", decided_by: { kind: "dialect", dialect: "tb-test", rule: "--series-*" } }]);
  });

  test("a dialect's name beats the keyword ladder", () => {
    const d = dialectOf({ name: "side", names: { "--background": "tb.side" } });
    const { tokenMap } = ok(map(":root { --background: #ffffff; }", [d]));
    expect(tokenNamed(tokenMap, "--background")!.roles).toEqual([{ role: "tb.side", decided_by: { kind: "dialect", dialect: "side", rule: "--background" } }]);
  });

  test("a pattern whose filled-in role is not a role does not match", () => {
    const { tokenMap, warnings } = ok(map(":root { --series-9: #3b7f8a; }", [TEST_DIALECT()]));
    expect(tokenNamed(tokenMap, "--series-9")!.roles).toEqual([]);
    expect(codes(warnings, "token.unmapped")).toEqual([{ code: "token.unmapped", token: "--series-9", unlistable: false }]);
  });

  test("with no dialect named, a shipped dialect is used when the stylesheet has every token it detects", () => {
    const { tokenMap } = ok(map(":root { --tb-test-page: #ffffff; --c1: #3b7f8a; }", [], [TEST_DIALECT()]));
    expect(tokenMap.dialects.map((d) => d.name)).toEqual(["tb-test"]);
    expect(tokenNamed(tokenMap, "--c1")!.roles[0]!.role).toBe("tb.chart.1");
  });

  test("a shipped dialect is not used when a dialect is named, or when a token it detects is missing", () => {
    const named = ok(map(":root { --tb-test-page: #ffffff; --c1: #3b7f8a; }", [charts2()], [TEST_DIALECT()])).tokenMap;
    expect(named.dialects.map((d) => d.name)).toEqual(["charts-two"]);
    const undetected = ok(map(":root { --c1: #3b7f8a; }", [], [TEST_DIALECT()])).tokenMap;
    expect(undetected.dialects).toEqual([]);
  });
});

describe("tokens whose names say nothing", () => {
  test("--c1 is reported as token.unmapped and never given a role", () => {
    const { tokenMap, warnings } = ok(map(":root { --c1: #3b7f8a; } .dark { --c1: #7cc3cc; }"));
    expect(tokenNamed(tokenMap, "--c1")!.roles).toEqual([]);
    expect(codes(warnings, "token.unmapped")).toEqual([{ code: "token.unmapped", token: "--c1", unlistable: false }]);
  });

  test("a token with no role that an extra pair names is an extra token, not unmapped", () => {
    const { tokenMap, warnings } = ok(buildTokenMap({
      bytes: bytes(join(EXAMPLES, "stylesheet.example.css")),
      path: "stylesheet.example.css",
      named: [EXAMPLE_DIALECT()],
      shipped: [],
    }));
    expect(tokenNamed(tokenMap, "--h1-color")!.roles).toEqual([]);
    expect(codes(warnings, "token.unmapped").map((w) => (w as { token: string }).token)).toEqual(["--c1"]);
  });

  test("a token whose name the format cannot list is reported, not renamed", () => {
    const { tokenMap, warnings } = ok(map(":root { --fond-clé: #ffffff; --bg: #ffffff; }"));
    expect(tokenMap.tokens.map((t) => t.name)).toEqual(["--bg"]);
    expect(codes(warnings, "token.unmapped")).toEqual([{ code: "token.unmapped", token: "--fond-clé", unlistable: true }]);
  });
});

describe("modes", () => {
  test("a @media (prefers-color-scheme: dark) block holds the dark mode and :root holds both", () => {
    const { tokenMap } = ok(map(":root { --bg: #ffffff; --fg: #111111; } @media (prefers-color-scheme: dark) { :root { --bg: #000000; } }"));
    expect(tokenMap.modes).toEqual(["light", "dark"]);
    expect(tokenNamed(tokenMap, "--bg")).toMatchObject({ colors: { light: "#ffffff", dark: "#000000" }, declarations: { light: 0, dark: 2 } });
    // One declaration shared by both modes: the same position in each.
    expect(tokenNamed(tokenMap, "--fg")).toMatchObject({ colors: { light: "#111111", dark: "#111111" }, declarations: { light: 0, dark: 0 } });
  });

  test("a token with a different value in each mode resolves a var() in each mode's own values", () => {
    const { tokenMap } = ok(map(":root { --accent: #b4553b; --link: var(--accent); } .dark { --accent: #e08a6f; }"));
    expect(tokenNamed(tokenMap, "--link")).toMatchObject({ colors: { light: "#b4553b", dark: "#e08a6f" }, declarations: { light: 0, dark: 0 } });
  });

  test("a dialect's mode rules replace the defaults, and a file with one mode lists one mode", () => {
    const d = dialectOf({ name: "dark-only", modes: [{ selector: ".theme-dark", applies_in: ["dark"] }] });
    const { tokenMap } = ok(map(":root { --bg: #ffffff; } .theme-dark { --bg: #000000; }", [d]));
    expect(tokenMap.mode_rules).toEqual([{ selector: ".theme-dark", applies_in: ["dark"] }]);
    expect(tokenMap.modes).toEqual(["dark"]);
    expect(tokenNamed(tokenMap, "--bg")).toEqual({ name: "--bg", colors: { dark: "#000000" }, declarations: { dark: 0 }, roles: [{ role: "tb.page", decided_by: { kind: "keyword", keyword: "bg" } }] });
  });

  test("the mode rules come from the first dialect that has them", () => {
    const names = dialectOf({ name: "names-only", names: { "--x": "tb.page" } });
    const modes = dialectOf({ name: "modes", modes: [{ selector: "body", applies_in: ["light", "dark"] }] });
    const later = dialectOf({ name: "later-modes", modes: [{ selector: "html", applies_in: ["dark"] }] });
    const { tokenMap } = ok(map("body { --x: #ffffff; }", [names, modes, later]));
    expect(tokenMap.mode_rules).toEqual([{ selector: "body", applies_in: ["light", "dark"] }]);
    expect(tokenNamed(tokenMap, "--x")!.roles[0]!.role).toBe("tb.page");
  });

  test("selectors that only look like modes are not read as modes", () => {
    // Known failure mode (the issue's test plan): a selector the parser misreads as a mode.
    const sheet = [
      ":root { --bg: #ffffff; }",
      ".dark-mode-toggle { --bg: #111111; }",
      ":root:not(.dark) { --bg: #222222; }",
      ".dark .card { --bg: #333333; }",
      "@media (prefers-color-scheme: dark) and (min-width: 40em) { :root { --bg: #444444; } }",
      "@container (min-width: 1px) { .dark { --bg: #555555; } }",
      ".dark { .nested { --bg: #666666; } }",
      ":root { .dark { --bg: #777777; } }",
    ].join("\n");
    const { tokenMap } = ok(map(sheet));
    expect(tokenNamed(tokenMap, "--bg")!.colors).toEqual({ light: "#ffffff", dark: "#ffffff" });
  });

  test("a declaration after a nested rule still belongs to its own block", () => {
    const { tokenMap } = ok(map(":root { --bg: #ffffff; } .dark { .nested { --x: #666666; } --bg: #000000; }"));
    expect(tokenNamed(tokenMap, "--bg")).toMatchObject({ colors: { light: "#ffffff", dark: "#000000" }, declarations: { light: 0, dark: 4 } });
  });
});

describe("var() resolution", () => {
  test("a cyclic var() is reported as token.unresolved and not listed, and no fallback rescues it", () => {
    const { tokenMap, warnings } = ok(map(":root { --bg: #ffffff; --a: var(--b, red); --b: var(--a); }"));
    expect(tokenMap.tokens.map((t) => t.name)).toEqual(["--bg"]);
    expect(codes(warnings, "token.unresolved")).toEqual([
      { code: "token.unresolved", token: "--a", failures: [{ mode: "light", reason: "cyclic-var", via: "--a" }, { mode: "dark", reason: "cyclic-var", via: "--a" }] },
      { code: "token.unresolved", token: "--b", failures: [{ mode: "light", reason: "cyclic-var", via: "--b" }, { mode: "dark", reason: "cyclic-var", via: "--b" }] },
    ]);
  });

  test("an undeclared var() uses its fallback, and without one is unresolved", () => {
    const lookup = (n: string) => ({ "--hue": "220" } as Record<string, string>)[n];
    expect(resolveValue("var(--missing, #123456)", lookup)).toEqual({ ok: true, value: "#123456" });
    expect(resolveValue("var(--missing)", lookup)).toEqual({ ok: false, reason: "unresolved-var", via: "--missing" });
    expect(resolveValue("hsl(var(--hue) 50% var(--l, 40%))", lookup)).toEqual({ ok: true, value: "hsl(220 50% 40%)" });
    expect(resolveValue("var(--missing, var(--hue))", lookup)).toEqual({ ok: true, value: "220" });
  });
});

describe("refusals", () => {
  test("a stylesheet with no colours is refused as input.no_tokens", () => {
    expect(map(":root { --radius: 0.5rem; --font: Inter, sans-serif; }")).toEqual({ ok: false, refusal: { code: "input.no_tokens", declared: 2 } });
    expect(map("")).toEqual({ ok: false, refusal: { code: "input.no_tokens", declared: 0 } });
  });

  test("a file that is not CSS is refused as input.not_css", () => {
    for (const text of ['{ "_schema": { "id": "x" } }', ":root { --bg: #fff;", "--bg: #fff;", ":root { --bg: #fff; } }", "/* never closed", 'a { content: "x }']) {
      const outcome = map(text);
      expect([text, outcome.ok ? "ok" : outcome.refusal.code]).toEqual([text, "input.not_css"]);
    }
    // Not UTF-8, though the rest would be CSS: a 0xff byte inside a comment.
    const latin1 = buildTokenMap({ bytes: new Uint8Array([...css(":root { --bg: #fff; } /* "), 0xff, ...css(" */")]), named: [], shipped: [] });
    expect(latin1.ok ? "ok" : latin1.refusal.code).toBe("input.not_css");
    const binary = buildTokenMap({ bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0xfe]), named: [], shipped: [] });
    expect(binary.ok ? "ok" : binary.refusal.code).toBe("input.not_css");
  });

  test("top-level at-rule statements are CSS", () => {
    expect(ok(map('@charset "utf-8"; @import url("x.css"); :root { --bg: #fff; }')).tokenMap.tokens.map((t) => t.name)).toEqual(["--bg"]);
  });
});

describe("dialect files", () => {
  test("a dialect that breaks its schema is refused, naming the file and the field", () => {
    expect(() => readDialect(css(JSON.stringify({ _schema: { id: "theme-book.dialect", version: "1.0.0" }, name: "x", names: { "--a": "tb.paeg" } })), "bad.json")).toThrow(/bad\.json.*\/names\/--a/);
    expect(() => readDialect(css("not json"), "bad.json")).toThrow(DialectError);
  });

  test("a dialect whose names key is not a custom property is refused", () => {
    expect(() => dialectOf({ name: "x", names: { "text-normal": "tb.page.ink" } })).toThrow(/text-normal/);
  });
});

describe("the keyword ladder", () => {
  // Oracle: the rungs as documented on keywordRole and in docs/topics/cli/README.md.
  const cases: [string, string | null, string | null][] = [
    ["--background", "tb.page", "background"],
    ["--bg", "tb.page", "bg"],
    ["--surface-1", "tb.page", "surface"],
    ["--text-normal", "tb.page.ink", "text"],
    ["--colorForeground", "tb.page.ink", "foreground"],
    ["--ink", "tb.page.ink", "ink"],
    ["--interactive-accent", "tb.action", "accent"],
    ["--accent-bg", "tb.action", "accent"],
    ["--text-on-accent", "tb.action.ink", "text+accent"],
    ["--link-color", "tb.action", "link"],
    ["--text-link", "tb.action", "link"],
    ["--c1", null, null],
    ["--h1-color", null, null],
    ["--textarea", null, null],
    ["--bg1", null, null],
  ];
  for (const [name, role, keyword] of cases) {
    test(`${name} is ${role ?? "unmapped"}`, () => {
      const got = keywordRole(name);
      const seen: (string | null)[] = got === null ? [null, null] : [got.role, got.decided_by.kind === "keyword" ? got.decided_by.keyword : got.decided_by.kind];
      expect(seen).toEqual([role, keyword]);
    });
  }

  test("random token names: no token gets two roles, and every role given is a role", () => {
    // A generated sweep (TESTING_STANDARDS rule 5): names built from ladder words, near misses and
    // noise, against the ladder and two dialects. Seeds are printed so a failure can be replayed.
    const seeds = [0x5eed46, (Math.random() * 2 ** 32) >>> 0];
    const words = ["bg", "background", "surface", "text", "fg", "foreground", "ink", "accent", "link", "primary", "on", "c1", "h2", "color", "Text", "BG", "muted", "series", "3", "textarea", "linkage"];
    const seps = ["-", "_", ""];
    const dialects = [TEST_DIALECT().dialect, EXAMPLE_DIALECT().dialect];
    for (const seed of seeds) {
      let s = seed;
      const next = () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 2 ** 32);
      const pick = <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)]!;
      const names = new Set<string>();
      while (names.size < 2000) {
        const n = 1 + Math.floor(next() * 4);
        names.add("--" + Array.from({ length: n }, () => pick(words)).join(pick(seps)));
      }
      const roleSet = new Set<string>(ROLES);
      let mapped = 0, unmapped = 0;
      // `body`: the example dialect's mode rules apply, and they have no `:root`.
      const sheet = "body {\n" + [...names].map((n) => `  ${n}: #808080;`).join("\n") + "\n}";
      const { tokenMap } = ok(map(sheet, [TEST_DIALECT(), EXAMPLE_DIALECT()]));
      for (const t of tokenMap.tokens) {
        expect([seed, t.name, t.roles.length <= 1]).toEqual([seed, t.name, true]);
        for (const r of t.roles) expect([seed, t.name, roleSet.has(r.role)]).toEqual([seed, t.name, true]);
        const direct = decideRole(t.name, dialects);
        expect<unknown[]>([seed, t.name, t.roles[0]?.role ?? null]).toEqual([seed, t.name, direct?.role ?? null]);
        if (t.roles.length) mapped++; else unmapped++;
      }
      // The corpus must exercise both outcomes, or the sweep proves nothing.
      expect([seed, tokenMap.tokens.length, mapped > 100, unmapped > 100]).toEqual([seed, names.size, true, true]);
    }
  });
});

describe("what is a colour", () => {
  test("a font weight of 700 is not a colour, so --h1-weight is unresolved, not unmapped", () => {
    const { tokenMap, warnings } = ok(map(":root { --bg: #ffffff; --h1-weight: 700; }"));
    expect(tokenMap.tokens.map((t) => t.name)).toEqual(["--bg"]);
    expect(codes(warnings, "token.unresolved").map((w) => (w as { token: string }).token)).toEqual(["--h1-weight"]);
  });
});

describe("Baker Street round 1 (PR #69)", () => {
  test("F-2: colour tokens whose names cannot be listed leave nothing to map: input.no_tokens, naming them", () => {
    expect(map(":root{--fond-é:#fff}")).toEqual({ ok: false, refusal: { code: "input.no_tokens", declared: 1, unlistable: ["--fond-é"] } });
  });

  test("F-3: a property outside a var() cycle that references into it takes its fallback", () => {
    // Oracle: css-variables-1 §2.3, the members of a cycle compute to the guaranteed-invalid value,
    // and §3, a var() naming a guaranteed-invalid value is replaced by its fallback.
    const decl: Record<string, string> = { "--x": "var(--a, red)", "--y": "var(--a)", "--a": "var(--b)", "--b": "var(--a)" };
    const lookup = (n: string) => decl[n];
    expect(resolveValue(decl["--x"]!, lookup, "--x")).toEqual({ ok: true, value: "red" });
    expect(resolveValue(decl["--y"]!, lookup, "--y")).toEqual({ ok: false, reason: "cyclic-var", via: "--a" });
    expect(resolveValue(decl["--a"]!, lookup, "--a")).toEqual({ ok: false, reason: "cyclic-var", via: "--a" });
    const { tokenMap } = ok(map(":root { --x: var(--a, red); --a: var(--b); --b: var(--a); }"));
    expect(tokenNamed(tokenMap, "--x")!.colors).toEqual({ light: "red", dark: "red" });
  });

  // F-4: map reads the mode selectors the audit reads, so the two agree on the same stylesheet.
  // Oracle: the audit's own parse of each stylesheet (parseTokensFromText), a differential.
  const FORMS: [string, string][] = [
    [":root.dark", ":root { --background: #ffffff; } :root.dark { --background: #000000; }"],
    ["html.dark", ":root { --background: #ffffff; } html.dark { --background: #000000; }"],
    ["html", "html { --background: #ffffff; } @media (prefers-color-scheme: dark) { html { --background: #000000; } }"],
    ['[data-mode="dark"]', ':root { --background: #ffffff; } [data-mode="dark"] { --background: #000000; }'],
    ['[data-mode="light"]', '[data-mode="light"] { --background: #ffffff; } .dark { --background: #000000; }'],
  ];
  for (const [form, sheet] of FORMS) {
    test(`F-4: ${form} holds a mode for map as it does for the audit`, () => {
      const audit = parseTokensFromText(sheet, "in.css");
      const { tokenMap, warnings } = ok(map(sheet));
      expect(tokenNamed(tokenMap, "--background")!.colors).toEqual({ light: audit.light.background!, dark: audit.dark.background! });
      expect(codes(warnings, "block.unmapped")).toEqual([]);
    });
  }

  test("F-4: a block with colour tokens that no mode rule matches is reported as block.unmapped", () => {
    const sheet = ":root { --bg: #ffffff; } .card { --card-bg: #eeeeee; --gap: 4px; } @media screen and (prefers-color-scheme: dark) { :root { --bg: #000000; } } .layout { --gap: 8px; }";
    const { tokenMap, warnings } = ok(map(sheet));
    expect(tokenNamed(tokenMap, "--bg")!.colors).toEqual({ light: "#ffffff", dark: "#ffffff" });
    expect(codes(warnings, "block.unmapped")).toEqual([
      { code: "block.unmapped", selector: ".card", media: null, tokens: ["--card-bg"] },
      { code: "block.unmapped", selector: ":root", media: "screen and (prefers-color-scheme: dark)", tokens: ["--bg"] },
    ]);
  });
});

describe("Codex review threads on PR #69: the cascade and CSS tokens as a browser reads them", () => {
  // Oracle for each: CSS Cascade 5 (§6.1 importance, §6.4 layers, specificity, then order) and
  // css-variables-1 (§2.2 the guaranteed-invalid initial value, §3 substitution of tokens).
  const colours = (sheet: string, name = "--bg") => tokenNamed(ok(map(sheet)).tokenMap, name)?.colors;

  test("an !important declaration beats a later normal one", () => {
    expect(colours(":root { --bg: #fff !important; --bg: #000; }")).toEqual({ light: "#fff", dark: "#fff" });
  });

  test("a more specific mode selector beats an earlier, less specific one: :root.dark over :root", () => {
    expect(colours(":root.dark { --bg: #000; } :root { --bg: #fff; }")).toEqual({ light: "#fff", dark: "#000" });
  });

  test("an unlayered declaration beats a layered one, whatever their order", () => {
    expect(colours(":root { --bg: #fff; } @layer base { :root { --bg: #000; } }")).toEqual({ light: "#fff", dark: "#fff" });
  });

  test("a later layer beats an earlier one, in the order the layers were first named", () => {
    expect(colours("@layer a { :root { --bg: #111; } } @layer b { :root { --bg: #222; } }")).toEqual({ light: "#222", dark: "#222" });
    expect(colours("@layer b, a; @layer a { :root { --bg: #111; } } @layer b { :root { --bg: #222; } }")).toEqual({ light: "#111", dark: "#111" });
  });

  test("among !important declarations an earlier layer wins, and any layer beats unlayered", () => {
    expect(colours("@layer a { :root { --bg: #111 !important; } } @layer b { :root { --bg: #222 !important; } }")).toEqual({ light: "#111", dark: "#111" });
    expect(colours("@layer a { :root { --bg: #111 !important; } } :root { --bg: #333 !important; }")).toEqual({ light: "#111", dark: "#111" });
  });

  test("an escaped quote in a selector is part of the selector, not the start of a string", () => {
    const sheet = ":root { --bg: #fff; }\n.before\\:content-\\[\\'\\'\\]::before { content: \"\"; }\n";
    expect(ok(map(sheet)).tokenMap.tokens.map((t) => t.name)).toEqual(["--bg"]);
  });

  test("a var() naming a property whose value is initial takes its fallback", () => {
    expect(colours(":root { --base: initial; --bg: var(--base, #123456); }")).toEqual({ light: "#123456", dark: "#123456" });
  });

  test("substitution keeps token boundaries: var(--part)d with --part: re is not the colour red", () => {
    const { tokenMap, warnings } = ok(map(":root { --x: #fff; --part: re; --bg: var(--part)d; }"));
    expect(tokenNamed(tokenMap, "--bg")).toBeUndefined();
    expect(codes(warnings, "token.unresolved").map((w) => (w as { token: string }).token)).toContain("--bg");
  });

  test("a var() inside a quoted string is text, not a reference", () => {
    const { tokenMap } = ok(map(':root { --x: #fff; --label: "var(--missing)"; --bg: var(--label, #123456); }'));
    expect(tokenNamed(tokenMap, "--bg")).toBeUndefined();
  });

  test("a property that names an independently cyclic one takes its fallback", () => {
    expect(colours(":root { --loop: var(--loop); --bg: var(--loop, #123456); }")).toEqual({ light: "#123456", dark: "#123456" });
  });

  test("a self-reference in an unused fallback still makes a cycle", () => {
    const { tokenMap } = ok(map(":root { --a: var(--b, var(--a)); --b: #ffffff; }"));
    expect(tokenNamed(tokenMap, "--a")).toBeUndefined();
  });
});
