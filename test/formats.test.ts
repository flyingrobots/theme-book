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
    expect(check("theme-book.token-map", e).ok).toBe(false);
  });

  test("a SHA-256 that is not 64 lowercase hex digits is refused", () => {
    const e = clone(example("theme-book.token-map"));
    e.stylesheet.sha256 = "ABC";
    expect(check("theme-book.token-map", e).ok).toBe(false);
  });

  test("a misspelled role is refused in a token map, a role file and a dialect", () => {
    const map = clone(example("theme-book.token-map"));
    map.tokens[0].role = "tb.paeg";
    const roles = clone(example("theme-book.role-file"));
    roles.roles["tb.paeg"] = roles.roles["tb.page"];
    const dialect = clone(example("theme-book.dialect"));
    dialect.names[Object.keys(dialect.names)[0]!] = "tb.paeg";
    expect([check("theme-book.token-map", map).ok, check("theme-book.role-file", roles).ok, check("theme-book.dialect", dialect).ok]).toEqual([false, false, false]);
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
    expect(check("theme-book.role-file", e).ok).toBe(false);
  });

  test("a token that is not a custom property is refused in a token map", () => {
    const e = clone(example("theme-book.token-map"));
    e.tokens[0].name = "background";
    expect(check("theme-book.token-map", e).ok).toBe(false);
  });

  test("a colour for a mode other than light or dark is refused", () => {
    const e = clone(example("theme-book.role-file"));
    e.roles["tb.page"].dim = "#000000";
    expect(check("theme-book.role-file", e).ok).toBe(false);
  });

  test("an unknown top-level field is refused in every format", () => {
    expect(FORMATS.map((id) => check(id, { ...example(id), surprise: true }).ok)).toEqual([false, false, false]);
  });
});
