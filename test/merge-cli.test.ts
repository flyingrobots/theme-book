// `theme --out` merges into a stylesheet that already exists (flyingrobots/theme-book#16).
// Oracle: the issue's acceptance criteria. The theme the merge writes is the 0.5.0 golden
// (test/fixtures/human-0.5.0/theme.css), which sets 62 tokens: 31 in :root and 31 in .dark.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkRecord, SCHEMAS } from "parley-vous/write";

// Every test spawns the CLI; a cold start under load takes seconds (see test/cli-output.test.ts).
setDefaultTimeout(30_000);

const ROOT = resolve(import.meta.dir, "..");
const CLI = join(ROOT, "bin", "theme-book");
const SEED = "#2563eb";
const THEME_TOKENS = 62;

interface Line {
  event: string;
  _schema: { id: string; version: string };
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

/** Every non-empty line of a stream, parsed and validated against the schema it declares. */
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

function result(stdout: string): Line {
  const hits = lines(stdout).filter((l) => l._schema.id === "theme-book.theme.result");
  expect(hits.length).toBe(1);
  return hits[0]!;
}

function inTempDir<T>(body: (cwd: string) => T): T {
  const cwd = mkdtempSync(join(tmpdir(), "theme-book-merge-"));
  try {
    return body(cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function cliIn(cwd: string, args: string[]) {
  const r = Bun.spawnSync([CLI, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  return { status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString() };
}

const REGISTRY = `:root {
  --radius: 0.625rem;
  --font-sans: "Geist", ui-sans-serif, sans-serif;
  --background: oklch(0.5 0 0);
}
`;

describe("theme --out over a stylesheet that exists", () => {
  test("keeps the stylesheet's --radius and font stack, and declares --background once per mode", () => {
    inTempDir((cwd) => {
      writeFileSync(join(cwd, "tokens.css"), REGISTRY, "utf8");
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", "tokens.css"]);
      expect(r.status).toBe(0);
      const written = readFileSync(join(cwd, "tokens.css"), "utf8");
      expect(written).toContain("\n  --radius: 0.625rem;\n  --font-sans: \"Geist\", ui-sans-serif, sans-serif;\n");
      expect(written.split("--background:").length - 1).toBe(2);
    });
  });

  test("the result line reports what the merge replaced, preserved and added", () => {
    inTempDir((cwd) => {
      writeFileSync(join(cwd, "tokens.css"), REGISTRY, "utf8");
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", "tokens.css"]);
      expect(r.status).toBe(0);
      expect(result(r.stdout).merge).toEqual({ created: false, replaced: 1, preserved: 2, added: THEME_TOKENS - 1 });
    });
  });

  test("--human names the merge in its note on stderr", () => {
    inTempDir((cwd) => {
      writeFileSync(join(cwd, "tokens.css"), REGISTRY, "utf8");
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", "tokens.css", "--human"]);
      expect(r.status).toBe(0);
      expect(r.stderr).toBe(`theme-book: merged css theme into tokens.css: 1 replaced, 2 preserved, ${THEME_TOKENS - 1} added\n`);
    });
  });

  test("--dry-run leaves the file's bytes alone and carries the merged stylesheet as text", () => {
    inTempDir((cwd) => {
      writeFileSync(join(cwd, "tokens.css"), REGISTRY, "utf8");
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", "tokens.css", "--dry-run"]);
      expect(r.status).toBe(0);
      // Oracle: the Parley-vous `--dry-run` flag performs no declared write; `--out` is theme's declared write.
      expect(readFileSync(join(cwd, "tokens.css"), "utf8")).toBe(REGISTRY);
      const line = result(r.stdout);
      expect(line.text).toContain("\n  --radius: 0.625rem;\n");
      expect(line.merge).toEqual({ created: false, replaced: 1, preserved: 2, added: THEME_TOKENS - 1 });
    });
  });

  test("a stylesheet that is not CSS is refused with out.unmergeable, exit 2, and left as it was", () => {
    inTempDir((cwd) => {
      const broken = ":root {\n  --radius: 0.625rem;\n";
      writeFileSync(join(cwd, "tokens.css"), broken, "utf8");
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", "tokens.css"]);
      expect(r.status).toBe(2);
      expect(lines(r.stderr).filter((l) => l.event === "error").map((l) => l.code)).toEqual(["out.unmergeable"]);
      expect(readFileSync(join(cwd, "tokens.css"), "utf8")).toBe(broken);
    });
  });
});

describe("theme --out to a path with no file", () => {
  test("creates the file and reports every token as added", () => {
    inTempDir((cwd) => {
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", "new.css"]);
      expect(r.status).toBe(0);
      expect(existsSync(join(cwd, "new.css"))).toBe(true);
      expect(result(r.stdout).merge).toEqual({ created: true, replaced: 0, preserved: 0, added: THEME_TOKENS });
    });
  });
});
