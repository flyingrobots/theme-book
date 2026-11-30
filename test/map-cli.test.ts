/**
 * `theme-book map`'s lines (flyingrobots/theme-book#46): each typed error and warning produced
 * from a stylesheet and checked against the schema its line names, the result line, and `--out`.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkRecord, SCHEMAS } from "parley-vous/write";
import { readDialect } from "../src/map/dialect";
import { buildTokenMap, serializeTokenMap } from "../src/map/token-map";

// Each test spawns the CLI; a cold start under load can take seconds (see cli-output.test.ts).
setDefaultTimeout(30_000);

const ROOT = resolve(import.meta.dir, "..");
const CLI = join(ROOT, "bin", "theme-book");
const EXAMPLES = join(ROOT, "schemas", "examples");
const STYLESHEET = join(EXAMPLES, "stylesheet.example.css");
const DIALECT = join(EXAMPLES, "dialect.example.json");
const TOKEN_MAP_SCHEMA = JSON.parse(readFileSync(join(ROOT, "schemas", "theme-book.token-map.schema.json"), "utf8"));

interface Line {
  event: string;
  _schema: { id: string; version: string };
  code?: string;
  detail?: Record<string, unknown>;
  [key: string]: unknown;
}

function schemaFor(id: string, version: string): unknown {
  if (id.startsWith("theme-book.")) {
    const schema = JSON.parse(readFileSync(join(ROOT, "schemas", `${id}.schema.json`), "utf8")) as { properties: { _schema: { properties: { version: { const: string } } } } };
    expect(schema.properties._schema.properties.version.const).toBe(version);
    return schema;
  }
  const found = SCHEMAS.find((s) => s.id === id && s.version === version);
  expect(found, `${id}@${version} is a schema the package ships`).toBeDefined();
  return found!.schema;
}

/** Every line of a stream, parsed and validated against the schema it names. */
function lines(stream: string): Line[] {
  return stream
    .split("\n")
    .filter((l) => l.length > 0)
    .map((l) => {
      const v = JSON.parse(l) as Line;
      const result = checkRecord(v, schemaFor(v._schema.id, v._schema.version));
      expect(result.ok ? [] : result.errors, `${v._schema.id} line validates`).toEqual([]);
      return v;
    });
}

/** Runs the CLI in a fresh working directory holding `files`, and reads back the files named in `readBack`. */
function run(args: string[], files: Record<string, string | Uint8Array> = {}, readBack: string[] = []) {
  const cwd = mkdtempSync(join(tmpdir(), "theme-book-map-"));
  try {
    for (const [name, content] of Object.entries(files)) writeFileSync(join(cwd, name), content);
    const r = Bun.spawnSync([CLI, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
    const back = Object.fromEntries(readBack.map((name) => [name, existsSync(join(cwd, name)) ? readFileSync(join(cwd, name), "utf8") : null]));
    return { status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString(), files: back };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const result = (stdout: string) => {
  const hits = lines(stdout).filter((l) => l._schema.id === "theme-book.map.result");
  expect(hits.length).toBe(1);
  return hits[0]!;
};

/** The one diagnostic line with `code` (and the `detail` fields given) on stderr, checked against its schema. */
function diagnostic(stderr: string, event: "error" | "warning", code: string, detail: Record<string, string> = {}): Line {
  const hits = lines(stderr).filter((l) => l.event === event && l.code === code && Object.entries(detail).every(([k, v]) => l.detail?.[k] === v));
  expect(hits.length, `one ${event} ${code} ${JSON.stringify(detail)}`).toBe(1);
  return hits[0]!;
}

describe("map: the result line", () => {
  test("carries the token map, which validates against theme-book.token-map, and exits 0", () => {
    const r = run(["map", STYLESHEET, "--dialect", DIALECT]);
    expect(r.status).toBe(0);
    const line = result(r.stdout);
    const checked = checkRecord(line.token_map, TOKEN_MAP_SCHEMA);
    expect(checked.ok ? [] : checked.errors).toEqual([]);
    expect((line.token_map as { dialects: { name: string }[] }).dialects.map((d) => d.name)).toEqual(["my-notes"]);
    expect((line.warnings as Record<string, string[]>)["token.unmapped"]).toEqual(["--c1"]);
  });

  test("--out writes the token map, byte-identical on two runs and to the library's", () => {
    const first = run(["map", STYLESHEET, "--dialect", DIALECT, "--out", "in.map.json"], {}, ["in.map.json"]);
    const second = run(["map", STYLESHEET, "--dialect", DIALECT, "--out", "in.map.json"], {}, ["in.map.json"]);
    expect([first.status, second.status]).toEqual([0, 0]);
    expect(result(first.stdout).path).toBe("in.map.json");
    expect(result(first.stdout).token_map).toBeUndefined();
    const written = first.files["in.map.json"]!;
    expect(second.files["in.map.json"]).toBe(written);
    const library = buildTokenMap({ bytes: readFileSync(STYLESHEET), path: STYLESHEET, named: [readDialect(readFileSync(DIALECT), DIALECT)], shipped: [] });
    expect(library.ok && serializeTokenMap(library.tokenMap)).toBe(written);
  });
});

// Each refusal is reported after the bootstrap line: one typed error line, and the run ends with
// 2, a reported error (Parley-vous spec §3.4 keeps 3 for a run that never reached its bootstrap
// line). Exactly one error line: a second one would be the writer reporting a crash.
const REFUSALS: [code: string, args: string[], files: Record<string, string>][] = [
  ["input.not_found", ["map", "missing.css"], {}],
  ["input.not_css", ["map", "tokens.json"], { "tokens.json": '{ "background": "#ffffff" }\n' }],
  ["input.no_tokens", ["map", "layout.css"], { "layout.css": ":root { --radius: 0.5rem; }\n" }],
  // Colour tokens whose names the token map cannot list leave nothing to map (Baker Street F-2).
  ["input.no_tokens", ["map", "accents.css"], { "accents.css": ":root{--fond-é:#fff}\n" }],
];

describe("map: typed errors, exit 2", () => {
  for (const [code, args, files] of REFUSALS) {
    test(`${code} (${args[1]}): exactly one error line, exit 2, no result`, () => {
      const r = run(args, files);
      expect(r.status).toBe(2);
      const errors = lines(r.stderr).filter((l) => l.event === "error");
      expect(errors.map((l) => l.code)).toEqual([code]);
      expect(lines(r.stdout).filter((l) => l._schema.id === "theme-book.map.result")).toEqual([]);
    });

    test(`${code} (${args[1]}) under --human: exactly one theme-book line on stderr, exit 2`, () => {
      const r = run([...args, "--human"], files);
      expect(r.status).toBe(2);
      const errorLines = r.stderr.split("\n").filter((l) => l.length > 0 && !l.startsWith("theme-book: warning:"));
      expect(errorLines.length, r.stderr).toBe(1);
      expect(errorLines[0]).toMatch(/^theme-book: /);
      expect(errorLines[0]).toContain(args[1]!);
    });
  }

  test("a refused stylesheet writes no token map with --out", () => {
    const r = run(["map", "accents.css", "--out", "out.map.json"], { "accents.css": ":root{--fond-é:#fff}\n" }, ["out.map.json"]);
    expect(r.status).toBe(2);
    expect(r.files["out.map.json"]).toBeNull();
    expect(lines(r.stdout).filter((l) => l._schema.id === "theme-book.map.result")).toEqual([]);
  });
});

describe("map: warnings, exit 0", () => {
  const SHEET = ":root { --bg: #ffffff; --c1: #3b7f8a; --loop: var(--loop); }\n";

  test("token.unmapped names a token that no dialect or keyword gave a role", () => {
    const r = run(["map", "in.css"], { "in.css": SHEET });
    expect(r.status).toBe(0);
    diagnostic(r.stderr, "warning", "token.unmapped", { token: "--c1" });
  });

  test("role.unfilled names a role no token fills", () => {
    const r = run(["map", "in.css"], { "in.css": SHEET });
    expect(r.status).toBe(0);
    diagnostic(r.stderr, "warning", "role.unfilled", { role: "tb.chart.1" });
    // --bg fills tb.page, so no warning names it.
    expect(lines(r.stderr).filter((l) => l.code === "role.unfilled" && l.detail?.role === "tb.page")).toEqual([]);
  });

  test("token.unresolved names a token whose value does not resolve to a colour", () => {
    const r = run(["map", "in.css"], { "in.css": SHEET });
    expect(r.status).toBe(0);
    diagnostic(r.stderr, "warning", "token.unresolved", { token: "--loop" });
  });

  test("block.unmapped names a block with colour tokens that no mode rule matches", () => {
    const r = run(["map", "in.css"], { "in.css": ":root { --bg: #ffffff; }\n.card { --card-bg: #eeeeee; }\n" });
    expect(r.status).toBe(0);
    diagnostic(r.stderr, "warning", "block.unmapped", { selector: ".card" });
    expect((result(r.stdout).warnings as Record<string, string[]>)["block.unmapped"]).toEqual([".card"]);
  });
});

describe("map: arguments", () => {
  test("an unknown dialect name is a usage error before the bootstrap line", () => {
    const r = run(["map", "in.css", "--dialect", "no-such-dialect"], { "in.css": ":root { --bg: #fff; }" });
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    const err = lines(r.stderr);
    expect(err.map((l) => l._schema.id)).toEqual(["parley-vous.startup.failed"]);
    expect(err[0]!.problem).toContain("no-such-dialect");
  });

  test("two dialects with one name are a usage error, since decided_by could not tell them apart", () => {
    const r = run(["map", "in.css", "--dialect", DIALECT, "--dialect", DIALECT], { "in.css": ":root { --bg: #fff; }" });
    expect(r.status).toBe(3);
    const err = lines(r.stderr);
    expect(err.map((l) => l._schema.id)).toEqual(["parley-vous.startup.failed"]);
    expect(err[0]!.problem).toContain('two dialects are named "my-notes"');
  });

  test("a dialect file that is not a dialect is a usage error naming the file", () => {
    const r = run(["map", "in.css", "--dialect", "./bad.json"], { "in.css": ":root { --bg: #fff; }", "bad.json": '{ "name": "x" }' });
    expect(r.status).toBe(3);
    expect(lines(r.stderr)[0]!.problem).toContain("./bad.json is not a theme-book.dialect 1.0.0");
  });

  test("--help describes map and the schema of its result", () => {
    const r = run(["map", "--help"]);
    expect(r.status).toBe(0);
    // Without `map`, `map --help` is the tool's help, which lists the other commands: name map.
    const commands = lines(r.stdout).filter((l) => l._schema.id === "parley-vous.command");
    expect(commands.map((l) => l.name)).toEqual(["map"]);
    expect((commands[0]!.emits as { id: string }[]).map((e) => e.id)).toContain("theme-book.map.result");
  });
});

describe("map --human", () => {
  test("prints a table of the tokens and their roles, and the warnings as theme-book lines", () => {
    const r = run(["map", STYLESHEET, "--dialect", DIALECT, "--human"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("--background-primary");
    expect(r.stdout).toMatch(/--background-primary +#fbf7f0 +#1d1a17 +tb\.page +my-notes: --background-primary/);
    expect(r.stdout).toMatch(/--c1 +#3b7f8a +#7cc3cc +\(no role\)/);
    expect(r.stderr).toContain("theme-book: warning: --c1");
  });

});
