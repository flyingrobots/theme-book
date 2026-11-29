import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { checkRecord } from "parley-vous/write";

// The three file formats of ADR 0001 (flyingrobots/theme-book#44): a dialect says how a
// vocabulary's token names become roles; a token map says what one stylesheet's tokens are; a role
// file holds a theme's colours under theme-book's roles. Each is checked with parley-vous's own
// checker, so a format uses only the JSON Schema subset the tool itself can evaluate.

const ROOT = resolve(import.meta.dir, "..");
const FORMATS = ["theme-book.dialect", "theme-book.token-map", "theme-book.role-file"] as const;
type Format = (typeof FORMATS)[number];

const read = (path: string): unknown => JSON.parse(readFileSync(join(ROOT, path), "utf8"));
const schemaPath = (id: Format) => `schemas/${id}.schema.json`;
const examplePath = (id: Format) => `schemas/examples/${id.replace("theme-book.", "")}.example.json`;
const schema = (id: Format) => (existsSync(join(ROOT, schemaPath(id))) ? read(schemaPath(id)) : undefined);
const example = (id: Format) => read(examplePath(id)) as Record<string, any>;
const check = (id: Format, value: unknown) => {
  const s = schema(id);
  return s === undefined ? { ok: false, errors: [`${schemaPath(id)} is missing`] } : checkRecord(value, s);
};
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
/** The checker's errors for a value, joined, so a refusal can be asserted by where it points. */
const refusal = (id: Format, value: unknown) => {
  const r = check(id, value);
  return r.ok ? "accepted" : r.errors.join("; ");
};

describe("the stylesheet file formats", () => {
  for (const id of FORMATS) {
    test(`${id}: the schema is at 1.0.0 under its own $id`, () => {
      const s = schema(id) as Record<string, unknown> | undefined;
      expect({ $id: s?.$id, title: s?.title }).toEqual({ $id: `https://flyingrobots.dev/theme-book/schemas/${id}/1.0.0`, title: id });
    });

    test(`${id}: the example validates and names its schema`, () => {
      const e = example(id);
      expect(e._schema).toEqual({ id, version: "1.0.0" });
      const r = check(id, e);
      expect(r.ok ? [] : r.errors).toEqual([]);
    });
  }

  test("a token map without the stylesheet's SHA-256 is refused", () => {
    const e = clone(example("theme-book.token-map"));
    delete e.stylesheet.sha256;
    expect(refusal("theme-book.token-map", e)).toContain("/stylesheet is missing sha256");
  });

  test("a SHA-256 that is not 64 lowercase hex digits is refused", () => {
    const e = clone(example("theme-book.token-map"));
    e.stylesheet.sha256 = "ABC";
    expect(refusal("theme-book.token-map", e)).toContain("/stylesheet/sha256 does not match");
  });

  test("a misspelled role is refused in a token map, a role file and a dialect", () => {
    const map = clone(example("theme-book.token-map"));
    map.tokens[0].roles[0].role = "tb.paeg";
    const roles = clone(example("theme-book.role-file"));
    roles.roles["tb.paeg"] = roles.roles["tb.page"];
    const dialect = clone(example("theme-book.dialect"));
    dialect.names[Object.keys(dialect.names)[0]!] = "tb.paeg";
    expect(refusal("theme-book.token-map", map)).toContain("/tokens/0/roles/0/role must be one of");
    expect(refusal("theme-book.role-file", roles)).toContain("/roles must not carry tb.paeg");
    expect(refusal("theme-book.dialect", dialect)).toMatch(/^\/names\/--[a-z-]+ must be one of/);
  });

  test("a role file with one mode only is valid (ADR 0002: either polarity can be the base)", () => {
    const e = clone(example("theme-book.role-file"));
    e.modes = ["dark"];
    for (const v of Object.values(e.roles) as Record<string, string>[]) delete v.light;
    for (const v of Object.values(e.extra_tokens) as Record<string, string>[]) delete v.light;
    const r = check("theme-book.role-file", e);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  test("an extra pair whose sides are both extra tokens is valid", () => {
    const e = clone(example("theme-book.role-file"));
    const [a, b] = Object.keys(e.extra_tokens);
    expect(b).toBeDefined();
    e.extra_pairs = [{ ink: { token: a }, surface: { token: b }, kind: "text" }];
    const r = check("theme-book.role-file", e);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  test("an extra pair side names a role or a token, never both", () => {
    const e = clone(example("theme-book.role-file"));
    e.extra_pairs[0].ink = { role: "tb.page.ink", token: "--text-normal" };
    expect(refusal("theme-book.role-file", e)).toContain("/extra_pairs/0/ink must match exactly one");
  });

  test("a token that is not a custom property is refused in a token map", () => {
    const e = clone(example("theme-book.token-map"));
    e.tokens[0].name = "background";
    expect(refusal("theme-book.token-map", e)).toContain("/tokens/0/name does not match");
  });

  test("a colour for a mode other than light or dark is refused", () => {
    const e = clone(example("theme-book.role-file"));
    e.roles["tb.page"].dim = "#000000";
    expect(refusal("theme-book.role-file", e)).toContain("/roles/tb.page must not carry dim");
  });

  test("an unknown top-level field is refused in every format", () => {
    for (const id of FORMATS) expect(refusal(id, { ...example(id), surprise: true })).toBe("/ must not carry surprise");
  });

  test("the examples are one chain: each records the digests of the files it was made from", () => {
    const sha = (p: string) => new Bun.CryptoHasher("sha256").update(readFileSync(join(ROOT, p))).digest("hex");
    const map = example("theme-book.token-map"), roles = example("theme-book.role-file");
    expect({
      mapStylesheet: map.stylesheet.sha256,
      mapDialect: map.dialects[0].sha256,
      rolesStylesheet: roles.sources.stylesheet_sha256,
      rolesMap: roles.sources.token_map_sha256,
    }).toEqual({
      mapStylesheet: sha("schemas/examples/stylesheet.example.css"),
      mapDialect: sha(examplePath("theme-book.dialect")),
      rolesStylesheet: sha("schemas/examples/stylesheet.example.css"),
      rolesMap: sha(examplePath("theme-book.token-map")),
    });
  });

  // Baker Street case theme-book-pr60-r1: H-F-1 (where each mode lives), H-F-2 (a token may fill
  // several roles), H-F-3 (what the schemas can state), H-F-5 (`sources`, not `made_from`).

  test("a token map records the mode rules map applied, which export needs to find each mode's block", () => {
    const e = clone(example("theme-book.token-map"));
    expect(e.mode_rules.length).toBeGreaterThan(0);
    delete e.mode_rules;
    expect(refusal("theme-book.token-map", e)).toContain("/ is missing mode_rules");
  });

  test("a token records, per mode, which mode rule's block declares its value", () => {
    const e = clone(example("theme-book.token-map"));
    expect(Object.keys(e.tokens[0].declarations).sort()).toEqual(["dark", "light"]);
    delete e.tokens[0].declarations;
    expect(refusal("theme-book.token-map", e)).toContain("/tokens/0 is missing declarations");
  });

  test("a mode rule says which modes its block applies in, so a block shared by both is one rule", () => {
    // shadcn: :root applies in light and in dark (where .dark overrides it); .dark only in dark.
    const e = clone(example("theme-book.token-map"));
    e.mode_rules = [{ selector: ":root", applies_in: ["light", "dark"] }, { selector: ".dark", applies_in: ["dark"] }];
    e.tokens[0].declarations = { light: 0, dark: 0 }; // one declaration, shared by both modes
    e.tokens[1].declarations = { light: 0, dark: 1 }; // overridden in dark
    const r = check("theme-book.token-map", e);
    expect(r.ok ? [] : r.errors).toEqual([]);
    e.mode_rules[1] = { selector: ".dark", mode: "dark" };
    expect(refusal("theme-book.token-map", e)).toContain("/mode_rules/1");
  });

  test("the example's exclusive mode classes give no token a colour its blocks do not declare", () => {
    // .theme-light and .theme-dark are never on the page together, so neither inherits from the other.
    const e = example("theme-book.token-map");
    const rules = Object.fromEntries(e.mode_rules.map((r: { selector: string; applies_in: string[] }) => [r.selector, r.applies_in]));
    expect(rules).toEqual({ body: ["light", "dark"], ".theme-light": ["light"], ".theme-dark": ["dark"] });
    for (const t of e.tokens) {
      expect(Object.keys(t.colors).sort()).toEqual(Object.keys(t.declarations).sort());
      for (const [mode, i] of Object.entries(t.declarations) as [string, number][]) expect(e.mode_rules[i].applies_in).toContain(mode);
    }
    // body is shared by both modes, so a token it declares has one declaration in both.
    const shared = e.tokens.find((t: { name: string }) => t.name === "--text-on-accent");
    expect(shared.declarations).toEqual({ light: 0, dark: 0 });
  });

  test("a dialect may leave out its mode rules, to sit in front of one that has them", () => {
    const e = clone(example("theme-book.dialect"));
    delete e.modes;
    const r = check("theme-book.dialect", e);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  test("a token may fill several roles, each with what decided it, or none", () => {
    const e = clone(example("theme-book.token-map"));
    e.tokens[0].roles.push({ role: "tb.raised", decided_by: { kind: "edit" } });
    e.tokens[1].roles = [];
    const r = check("theme-book.token-map", e);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  test("a role without what decided it is refused", () => {
    const e = clone(example("theme-book.token-map"));
    delete e.tokens[0].roles[0].decided_by;
    expect(refusal("theme-book.token-map", e)).toContain("/tokens/0/roles/0 is missing decided_by");
  });

  test("a mode listed twice is refused in a token map and a role file", () => {
    const map = clone(example("theme-book.token-map")), roles = clone(example("theme-book.role-file"));
    map.modes = ["dark", "dark"];
    roles.modes = ["light", "light"];
    expect(refusal("theme-book.token-map", map)).toContain("/modes");
    expect(refusal("theme-book.role-file", roles)).toContain("/modes");
  });

  test("a dialect pattern's role without * must be one of the roles; with * it is a pattern", () => {
    const typo = clone(example("theme-book.dialect"));
    typo.patterns = [{ glob: "--accent-*", role: "tb.paeg" }];
    expect(refusal("theme-book.dialect", typo)).toContain("/patterns/0/role");
    const ok = clone(example("theme-book.dialect"));
    ok.patterns = [{ glob: "--chart-*", role: "tb.chart.*" }, { glob: "--accent-*", role: "tb.highlight" }];
    const r = check("theme-book.dialect", ok);
    expect(r.ok ? [] : r.errors).toEqual([]);
    for (const bad of [{ glob: "--x-*-*", role: "tb.*.*" }, { glob: "--x-*", role: "tb.page*" }]) {
      const e = clone(example("theme-book.dialect"));
      e.patterns = [bad];
      expect(refusal("theme-book.dialect", e)).toContain("/patterns/0");
    }
  });

  test("a role file names the files it was made from as sources, not made_from", () => {
    const e = clone(example("theme-book.role-file"));
    expect(Object.keys(e.sources).sort()).toEqual(["stylesheet_sha256", "token_map_sha256"]);
    e.made_from = e.sources;
    expect(refusal("theme-book.role-file", e)).toContain("/ must not carry made_from");
  });
});
