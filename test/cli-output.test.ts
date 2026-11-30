/**
 * The CLI's output contract (flyingrobots/theme-book#36): Parley-vous JSON Lines by default,
 * `--human` for the 0.5.0 prose, exit statuses per Parley-vous spec §3.4.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { evaluateAudit, parseTokensFromText } from "../src/audit";
import { suggestCompanionColors } from "../src/books";
import { checkRecord, SCHEMAS } from "parley-vous/write";
import pkg from "../package.json" with { type: "json" };

// Every test here spawns the CLI at least once: a cold start is about a second, and several under
// load, so bun's default of 5 s per test timed out on a loaded machine (2 of 28 shuffled runs).
setDefaultTimeout(30_000);

const ROOT = resolve(import.meta.dir, "..");
const CLI = join(ROOT, "bin", "theme-book");
const FIX = join(ROOT, "test", "fixtures", "human-0.5.0");
const SEED = "#2563eb";

interface Line {
  event: string;
  _schema: { id: string; version: string };
  [key: string]: unknown;
}

/** Runs the CLI in `cwd`. */
function cliIn(cwd: string, args: string[], command: string[] = [CLI]) {
  const r = Bun.spawnSync([...command, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  return { status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString(), cwd };
}

/** Runs `body` in a fresh working directory, so the receipts and files it makes land outside the repository. */
function inTempDir<T>(body: (cwd: string) => T): T {
  const cwd = mkdtempSync(join(tmpdir(), "theme-book-cli-"));
  try {
    return body(cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

/** Runs the CLI in a fresh working directory. */
function cli(args: string[]) {
  return inTempDir((cwd) => cliIn(cwd, args));
}

/** The schema a line declares: the protocol's from the package, theme-book's own from `schemas/`. */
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
      expect(typeof v).toBe("object");
      expect(typeof v._schema?.id).toBe("string");
      expect(typeof v._schema?.version).toBe("string");
      const result = checkRecord(v, schemaFor(v._schema.id, v._schema.version));
      expect(result.ok ? [] : result.errors, `${v._schema.id} line validates`).toEqual([]);
      return v;
    });
}

function only(ls: Line[], id: string): Line {
  const hits = ls.filter((l) => l._schema.id === id);
  expect(hits.map((l) => l._schema.id)).toEqual([id]);
  return hits[0]!;
}

const fixture = (name: string) => readFileSync(join(FIX, name), "utf8");

/**
 * The 0.5.0 theme golden, as this version prints it. The golden's second line names the version
 * that wrote it (`theme-book v0.5.0`); a release bumps that and nothing else, so the expected text
 * swaps in package.json's version on that one line and every other byte is compared as 0.5.0 wrote it.
 */
function themeGolden(): string {
  const golden = fixture("theme.css");
  const stamp = "/* theme-book v0.5.0 · ";
  expect(golden.split("\n")[1]!.startsWith(stamp), "the golden's version line is where themeGolden expects it").toBe(true);
  return golden.replace(stamp, `/* theme-book v${pkg.version} · `);
}

describe("JSON Lines by default", () => {
  test("suggest: bootstrap, one theme-book.suggest.result carrying the library's answer, end 0", () => {
    const r = cli(["suggest", "--seed", SEED]);
    expect(r.status).toBe(0);
    const out = lines(r.stdout);
    lines(r.stderr);
    expect(out[0]!._schema.id).toBe("parley-vous.run.bootstrap");
    expect(out.at(-1)!._schema.id).toBe("parley-vous.end");
    expect(out.at(-1)!.status).toBe(0);
    const result = only(out, "theme-book.suggest.result");
    expect(result._schema.version).toBe("1.0.0");
    expect(result.suggestion).toEqual(JSON.parse(JSON.stringify(suggestCompanionColors({ seeds: [SEED], mood: "neutral", generator: "oklch", count: 8 }))));
  });

  test("theme: the result line carries the rendered theme in the requested format", () => {
    const r = cli(["theme", "--seed", SEED]);
    expect(r.status).toBe(0);
    const result = only(lines(r.stdout), "theme-book.theme.result");
    expect(result._schema.version).toBe("1.0.0");
    expect(result.format).toBe("css");
    expect(result.text).toBe(themeGolden());
    expect(result.path).toBeUndefined();
  });

  test("theme --out: the file holds the theme and the result line names the path instead of the text", () => {
    const dir = mkdtempSync(join(tmpdir(), "theme-book-out-"));
    try {
      const path = join(dir, "tokens.css");
      const r = cli(["theme", "--seed", SEED, "--out", path]);
      expect(r.status).toBe(0);
      expect(readFileSync(path, "utf8")).toBe(themeGolden());
      const result = only(lines(r.stdout), "theme-book.theme.result");
      expect(result.path).toBe(path);
      expect(result.text).toBeUndefined();
      lines(r.stderr);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("theme --audit: the audit rides on the result line", () => {
    const r = cli(["theme", "--seed", SEED, "--audit"]);
    expect(r.status).toBe(0);
    const result = only(lines(r.stdout), "theme-book.theme.result");
    expect((result.audit as { status: string }).status).toBe("pass");
    lines(r.stderr);
  });

  test("audit: one theme-book.audit.report carrying the library's report", () => {
    const file = join(FIX, "theme.css");
    const r = cli(["audit", file]);
    expect(r.status).toBe(0);
    const report = only(lines(r.stdout), "theme-book.audit.report");
    expect(report._schema.version).toBe("1.0.0");
    const expected = evaluateAudit(parseTokensFromText(fixture("theme.css"), file), { standard: "wcag-aa" });
    expect(report.report).toEqual(JSON.parse(JSON.stringify(expected)));
    lines(r.stderr);
  });
});

describe("exit statuses follow Parley-vous spec §3.4", () => {
  test("a failed audit exits 1 and still ends the run", () => {
    const r = cli(["audit", join(FIX, "audit-fail.css")]);
    expect(r.status).toBe(1);
    const out = lines(r.stdout);
    expect(out.at(-1)!.status).toBe(1);
  });

  test("an incomplete audit exits 5, never 3", () => {
    const r = cli(["audit", join(FIX, "audit-incomplete.css")]);
    expect(r.status).toBe(5);
    expect(lines(r.stdout).at(-1)!.status).toBe(5);
  });

  test("an unknown option is a usage error before the bootstrap line: exit 3, one startup.failed line, empty stdout", () => {
    const r = cli(["theme", "--seed", SEED, "--bogus-flag"]);
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    const err = lines(r.stderr);
    expect(err.map((l) => l._schema.id)).toEqual(["parley-vous.startup.failed"]);
  });

  test("a missing audit file is a usage error too", () => {
    const r = cli(["audit", "no-such-file.css"]);
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    expect(lines(r.stderr).map((l) => l._schema.id)).toEqual(["parley-vous.startup.failed"]);
  });
});

describe("discovery", () => {
  test("--schema prints schema lines for theme-book's three result messages and exits 0", () => {
    const r = cli(["--schema"]);
    expect(r.status).toBe(0);
    const ids = lines(r.stdout).map((l) => l._schema.id);
    expect(ids).toContain("parley-vous.schema");
    const described = lines(r.stdout)
      .filter((l) => l._schema.id === "parley-vous.schema")
      .map((l) => l.id as string);
    for (const id of ["theme-book.suggest.result", "theme-book.theme.result", "theme-book.audit.report"]) {
      expect(described).toContain(id);
    }
  });

  test("<command> --help is a command line and exits 0", () => {
    for (const cmd of ["suggest", "theme", "audit"]) {
      const r = cli([cmd, "--help"]);
      expect(r.status).toBe(0);
      expect(lines(r.stdout).map((l) => l._schema.id)).toContain("parley-vous.command");
    }
  });

  test("every theme-book message has its schema under schemas/", () => {
    for (const id of ["theme-book.suggest.result", "theme-book.theme.result", "theme-book.audit.report"]) {
      const path = join(ROOT, "schemas", `${id}.schema.json`);
      expect(existsSync(path)).toBe(true);
      const schema = JSON.parse(readFileSync(path, "utf8")) as { properties: { _schema: { properties: { id: { const: string } } } } };
      expect(schema.properties._schema.properties.id.const).toBe(id);
    }
  });
});

describe("--human gives back the 0.5.0 prose", () => {
  test("suggest", () => {
    const r = cli(["suggest", "--seed", SEED, "--human"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(fixture("suggest.txt"));
  });

  test("theme", () => {
    const r = cli(["theme", "--seed", SEED, "--human"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(themeGolden());
  });

  test("audit, passing and failing", () => {
    const pass = cli(["audit", join(FIX, "theme.css"), "--human"]);
    expect(pass.status).toBe(0);
    expect(pass.stdout).toBe(fixture("audit.txt"));
    const failed = cli(["audit", join(FIX, "audit-fail.css"), "--human"]);
    expect(failed.status).toBe(1);
    expect(failed.stdout).toBe(fixture("audit-fail.txt"));
  });

  test("audit, incomplete: exit 5 and exactly the 0.5.0 text", () => {
    const r = cli(["audit", join(FIX, "audit-incomplete.css"), "--human"]);
    expect(r.status).toBe(5);
    expect(r.stdout).toBe(fixture("audit-incomplete.txt"));
    expect(r.stderr).toBe("");
  });

  // One test per format, each spawning the CLI twice: ten spawns in one test ran past the timeout
  // under load (theme-book#75).
  for (const args of [["--format", "w3-tokens"], ["--format", "svg"], ["--format", "json"], ["--native"], ["--hex"]]) {
    test(`theme ${args.join(" ")} --human prints exactly the text its result line carries, with no newline added`, () => {
      const json = only(lines(cli(["theme", "--seed", SEED, ...args]).stdout), "theme-book.theme.result");
      const human = cli(["theme", "--seed", SEED, ...args, "--human"]);
      expect(human.status).toBe(0);
      expect(human.stdout).toBe(json.text as string);
    });
  }
});

describe("--dry-run writes no declared output (F-1, Baker Street theme-book#37)", () => {
  test("theme --out --dry-run leaves an existing file's bytes alone and carries the theme as text", () => {
    inTempDir((cwd) => {
      const kept = "/* the user's own tokens */\n";
      writeFileSync(join(cwd, "keep.css"), kept, "utf8");
      const r = cliIn(cwd, ["theme", "--seed", "#333", "--out", "keep.css", "--dry-run"]);
      expect(r.status).toBe(0);
      // Oracle: the Parley-vous `--dry-run` flag performs no declared write; `--out` is theme's declared write.
      expect(readFileSync(join(cwd, "keep.css"), "utf8")).toBe(kept);
      const out = lines(r.stdout);
      lines(r.stderr);
      expect(out[0]!.dry_run).toBe(true);
      const result = only(out, "theme-book.theme.result");
      expect(typeof result.text).toBe("string");
      expect(result.path).toBeUndefined();
    });
  });
});

describe("theme --human keeps 0.5.0's streams: the theme on stdout, the rest on stderr (F-3)", () => {
  test("--audit: the theme alone on stdout, the audit on stderr", () => {
    const r = cli(["theme", "--seed", SEED, "--audit", "--human"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(themeGolden());
    expect(r.stderr).toBe(fixture("theme-audit.stderr.txt"));
  });

  test("--out: the note on stderr with its theme-book: prefix, and no theme on stdout", () => {
    inTempDir((cwd) => {
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", "o.css", "--human"]);
      expect(r.status).toBe(0);
      expect(r.stderr).toBe("theme-book: wrote css theme to o.css\n");
      // 0.5.0 printed nothing on stdout (humanVerbatim, flyingrobots/parley-vous#235).
      expect(r.stdout).toBe("");
      expect(readFileSync(join(cwd, "o.css"), "utf8")).toBe(themeGolden());
    });
  });

  test("--out --audit: the audit on stdout, where 0.5.0 put it once the theme had gone to the file", () => {
    inTempDir((cwd) => {
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", "o.css", "--audit", "--human"]);
      expect(r.status).toBe(0);
      // Oracle: 0.5.0's src/cli.ts wrote "\n" + the audit to stdout when --out took the theme.
      expect(r.stdout).toBe(fixture("theme-audit.stderr.txt"));
      expect(r.stderr).toBe("theme-book: wrote css theme to o.css\n");
    });
  });
});

describe("exit statuses match the documented table (F-6)", () => {
  test("suggest: an unreadable --seed is a usage error, exit 3 before the bootstrap line", () => {
    const r = cli(["suggest", "--seed", "notacolor"]);
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    expect(lines(r.stderr).map((l) => l._schema.id)).toEqual(["parley-vous.startup.failed"]);
  });

  test("suggest: an unreadable --surface is a usage error too", () => {
    const r = cli(["suggest", "--seed", "#333", "--surface", "notacolor"]);
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    expect(lines(r.stderr).map((l) => l._schema.id)).toEqual(["parley-vous.startup.failed"]);
  });

  test("theme: an --out that cannot be written is a structured out.unwritable error, exit 2, with no result line", () => {
    inTempDir((cwd) => {
      const r = cliIn(cwd, ["theme", "--seed", SEED, "--out", join("no-such-dir", "x.css")]);
      expect(r.status).toBe(2);
      const out = lines(r.stdout);
      expect(out.map((l) => l._schema.id)).toEqual(["parley-vous.run.bootstrap", "parley-vous.end"]);
      const err = only(lines(r.stderr), "parley-vous.error");
      expect(err.code).toBe("out.unwritable");
    });
  });

  test("theme --human: a stderr that cannot be written is an output failure, exit 4", () => {
    // stderr is a descriptor opened read-only, so the audit's write to it fails (EBADF).
    const readOnly = openSync(join(FIX, "theme.css"), "r");
    try {
      const r = inTempDir((cwd) => Bun.spawnSync([CLI, "theme", "--seed", SEED, "--audit", "--human"], { cwd, stdout: "pipe", stderr: readOnly }));
      expect(r.exitCode).toBe(4);
      expect(r.stdout.toString()).toBe(themeGolden());
    } finally {
      closeSync(readOnly);
    }
  });

  test("theme: a crash while building the theme is the tool's error, exit 2, not a usage error", () => {
    // Fault injection: the preload replaces buildThemeBook with one that throws a plain Error.
    const preload = join(ROOT, "test", "fixtures", "crash-build.ts");
    const r = inTempDir((cwd) => cliIn(cwd, ["theme", "--seed", SEED], ["bun", "--preload", preload, join(ROOT, "src", "cli.ts")]));
    expect(r.status).toBe(2);
    expect(lines(r.stdout)[0]!._schema.id).toBe("parley-vous.run.bootstrap");
    const err = only(lines(r.stderr), "parley-vous.error");
    expect(err.code).toBe("uncaught.exception");
    expect(String(err.problem)).toContain("injected engine defect");
  });
});

describe("audit --strict-distinctness (theme model rule D1, flyingrobots/theme-book#3)", () => {
  const DISTINCT = join(ROOT, "test", "fixtures", "chart-distinctness.css");

  test("requires distinctness: chart colours that merge under deuteranopia fail the audit, exit 1", () => {
    const r = cli(["audit", DISTINCT, "--strict-distinctness"]);
    expect(r.status).toBe(1);
    const report = only(lines(r.stdout), "theme-book.audit.report").report as {
      status: string;
      distinctness: { required: boolean; failed: number };
    };
    expect([report.status, report.distinctness.required, report.distinctness.failed]).toEqual(["fail", true, 1]);
    lines(r.stderr);
  });

  test("without the flag the same file passes, its distinctness reported but not required", () => {
    const r = cli(["audit", DISTINCT]);
    expect(r.status).toBe(0);
    const report = only(lines(r.stdout), "theme-book.audit.report").report as { distinctness: { required: boolean; failed: number } };
    expect([report.distinctness.required, report.distinctness.failed]).toEqual([false, 1]);
  });

  test("--human names the merged pair, the vision and the floor", () => {
    const r = cli(["audit", DISTINCT, "--strict-distinctness", "--human"]);
    expect(r.status).toBe(1);
    const failures = r.stdout.split("\n").filter((l) => l.startsWith("[FAIL]"));
    expect(failures).toEqual(["[FAIL] (light · deuteranopia) chart-1 and chart-2 are OKLab 0.000 apart, below 0.05"]);
    expect(r.stdout).toContain("Distinctness (theme model rule D1");
  });

  test("--human without the flag prints no distinctness section, as 0.5.0 did not", () => {
    const r = cli(["audit", DISTINCT, "--human"]);
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain("Distinctness");
  });
});

describe("theme --cvd-safe (CVD-safe charts, flyingrobots/theme-book#3)", () => {
  /** The arguments of a recipe command, as a shell would split it (seeds are double-quoted). */
  const argsOf = (command: string) => (command.match(/"[^"]*"|\S+/g) ?? []).map((w) => w.replace(/^"(.*)"$/, "$1")).slice(2);

  test("builds, and the theme's recipe command replays it to the same text", () => {
    const first = cli(["theme", "--seed", "#dc2626", "--cvd-safe", "--human"]);
    expect(first.status).toBe(0);
    const command = /^\/\* (theme-book theme .*) \*\/$/m.exec(first.stdout)?.[1];
    expect(command).toBeDefined();
    expect(argsOf(command!)).toContain("--cvd-safe");
    const replay = cli(["theme", ...argsOf(command!), "--human"]);
    expect(replay.status).toBe(0);
    expect(replay.stdout).toBe(first.stdout);
  });

  test("a preset without chart colours refuses it as a usage error, exit 3", () => {
    const r = cli(["theme", "--seed", "#dc2626", "--preset", "semantic", "--cvd-safe"]);
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    const err = only(lines(r.stderr), "parley-vous.startup.failed");
    expect(String(err.problem ?? JSON.stringify(err))).toContain("--preset semantic");
  });

  test("a derived mood refuses it as a usage error, exit 3", () => {
    const r = cli(["theme", "--seed", "#dc2626", "--seed", "#16a34a", "--mood", "corporate", "--cvd-safe"]);
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    const err = only(lines(r.stderr), "parley-vous.startup.failed");
    expect(String(err.problem ?? JSON.stringify(err))).toContain("--mood corporate");
  });
});
