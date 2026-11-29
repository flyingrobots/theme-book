/**
 * `--human` on the paths where a run goes wrong prints what 0.5.0 printed, byte for byte (Baker
 * Street theme-book#37: R-18 route A1, R-19, R-26, R-34). The exit statuses are this release's.
 *
 * Oracle: 0.5.0's own output. test/fixtures/human-0.5.0/errors/ holds stderr (and any stdout) that
 * scripts/capture-human-0.5.0-errors.ts captured from commit f8ffd31 (package version 0.5.0), run
 * with the same arguments, without `--human`, in a fresh working directory with relative paths.
 * That directory is written `<cwd>` in the goldens; the expected text puts this run's directory
 * back in its place, and nothing is done to the actual output.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

// Every test spawns the CLI: a cold start is about a second, and several under load.
setDefaultTimeout(30_000);

const ROOT = resolve(import.meta.dir, "..");
const CLI = join(ROOT, "bin", "theme-book");
const FIX = join(ROOT, "test", "fixtures", "human-0.5.0");
const ERRORS = join(FIX, "errors");
const SEED = "#2563eb";

interface Case {
  name: string;
  args: string[];
  files?: Record<string, string>;
}

const manifest = JSON.parse(readFileSync(join(ERRORS, "cases.json"), "utf8")) as { usage: Case[]; run: Case[] };
const runCase = (name: string): Case => manifest.run.find((c) => c.name === name)!;

/** The environment for a run: the caller's, with the writer's state directory in `state` and no history stream. */
function envWith(state: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith("PARLEY_VOUS")) env[k] = v;
  env.XDG_STATE_HOME = state;
  return env;
}

interface Ran {
  status: number;
  stdout: string;
  stderr: string;
  cwd: string;
  /** Whether the run left a `.parley-vous/` in its working directory. */
  parleyDir: boolean;
}

/** Runs `command args` in a fresh working directory holding the case's files. */
function runIn(c: Case, args: string[], command: string[] = [CLI]): Ran {
  // The working directory and the writer's state directory, side by side in one scratch directory.
  const base = realpathSync(mkdtempSync(join(tmpdir(), "theme-book-human-")));
  const cwd = join(base, "work");
  try {
    mkdirSync(cwd);
    for (const [to, from] of Object.entries(c.files ?? {})) {
      mkdirSync(dirname(join(cwd, to)), { recursive: true });
      copyFileSync(join(FIX, from), join(cwd, to));
    }
    const r = Bun.spawnSync([...command, ...args], { cwd, env: envWith(join(base, "state")), stdout: "pipe", stderr: "pipe" });
    return { status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString(), cwd, parleyDir: existsSync(join(cwd, ".parley-vous")) };
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

/** A golden with this run's working directory in place of `<cwd>`. */
const golden = (file: string, cwd: string): string => readFileSync(join(ERRORS, file), "utf8").replaceAll("<cwd>", cwd);

describe("--human prints 0.5.0's usage errors, exits 3 and writes nothing else (R-18)", () => {
  test.each(manifest.usage.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const r = runIn(c, [...c.args, "--human"]);
    expect(r.stderr).toBe(golden(`${c.name}.stderr.txt`, r.cwd));
    expect(r.stdout).toBe("");
    expect(r.status).toBe(3);
    expect(r.parleyDir, "a usage error under --human never reaches the writer, so no .parley-vous/ is made").toBe(false);
  });
});

describe("--human after the bootstrap line prints 0.5.0's text, with this release's exit status", () => {
  test("an --out that cannot be written: 0.5.0's errno message alone, exit 2 (R-19)", () => {
    const c = runCase("out-unwritable");
    const r = runIn(c, [...c.args, "--human"]);
    expect(r.stderr).toBe(golden("out-unwritable.stderr.txt", r.cwd));
    expect(r.stdout).toBe("");
    expect(r.status).toBe(2);
  });

  test("a crash inside theme-book: 0.5.0's message alone, without the writer's uncaught prefix, exit 2 (R-19)", () => {
    // Fault injection: the preload replaces buildThemeBook with one that throws a plain Error.
    const c = runCase("crash");
    const r = runIn(c, [...c.args, "--human"], ["bun", "--preload", join(ROOT, "test", "fixtures", "crash-build.ts"), join(ROOT, "src", "cli.ts")]);
    expect(r.stderr).toBe(golden("crash.stderr.txt", r.cwd));
    expect(r.stdout).toBe("");
    expect(r.status).toBe(2);
  });

  test("a receipt relocated by a user's own .parley-vous/.gitignore: no warning, 0.5.0's output, exit 0 (R-26)", () => {
    const c = runCase("receipt-relocated");
    const r = runIn(c, [...c.args, "--human"]);
    expect(r.stderr).toBe(golden("receipt-relocated.stderr.txt", r.cwd));
    expect(r.stdout).toBe(golden("receipt-relocated.stdout.txt", r.cwd));
    expect(r.status).toBe(0);
  });

  test("a closed pipe under pipefail: nothing on stderr, exit 4 (R-34)", () => {
    // The SVG is about 170 KB, far more than a pipe holds, so the write is still going when head exits.
    const r = Bun.spawnSync(["bash", "-c", `set -o pipefail; "$0" theme --seed '${SEED}' --format svg --human | head -c 10`, CLI], { stdout: "pipe", stderr: "pipe" });
    expect(r.stderr.toString()).toBe("");
    expect(r.stdout.toString().length).toBe(10);
    expect(r.exitCode).toBe(4);
  });
});

describe("an empty --surface means the default surface, as in 0.5.0 (R-22)", () => {
  const none: Case = { name: "surface", args: [] };
  // Oracle: 0.5.0's suggestCompanionColors took a falsy surface as none (src/books.ts, `opts.surface ? … : default`).
  test.each([
    ["--surface \"\"", ["--surface", ""]],
    ["--surface=", ["--surface="]],
  ])("%s under --human prints what no --surface prints, exit 0", (_name, flag) => {
    const r = runIn(none, ["suggest", "--seed", SEED, ...flag, "--human"]);
    expect(r.stdout).toBe(readFileSync(join(FIX, "suggest.txt"), "utf8"));
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  });

  test.each([
    ["--surface \"\"", ["--surface", ""]],
    ["--surface=", ["--surface="]],
  ])("%s by default carries the suggestion no --surface carries, exit 0", (_name, flag) => {
    const result = (stdout: string) => stdout.split("\n").filter((l) => l.includes('"theme-book.suggest.result"')).map((l) => (JSON.parse(l) as { suggestion: unknown }).suggestion);
    const withFlag = runIn(none, ["suggest", "--seed", SEED, ...flag]);
    const without = runIn(none, ["suggest", "--seed", SEED]);
    expect(withFlag.status).toBe(0);
    expect(result(withFlag.stdout)).toEqual(result(without.stdout));
    expect(result(withFlag.stdout)).toHaveLength(1);
  });
});

describe("--human with no command names the fault in 0.5.0's form (R-37, Baker Street theme-book#37 round 3)", () => {
  // The documented line, not a capture of the head: 0.5.0 had no "no command" error.
  const NO_COMMAND = 'theme-book: no command named. Run "theme-book --help" for usage.\n';
  const empty: Case = { name: "no-command", args: [] };
  for (const args of [["--human"], ["--humanize"], ["--human", "--dry-run"], ["--dry-run", "--human"], ["--human", "--"], ["--human", "--", "theme", "--seed", SEED]]) {
    test(JSON.stringify(args), () => {
      const r = runIn(empty, args);
      expect(r.stderr).toBe(NO_COMMAND);
      expect(r.stdout).toBe("");
      expect(r.status).toBe(3);
      expect(r.parleyDir).toBe(false);
    });
  }

  test("controls: an unknown command keeps its golden, and --help still exits 0", () => {
    const frob = runIn(empty, ["--human", "frob"]);
    expect([frob.status, frob.stderr]).toEqual([3, 'theme-book: unknown command "frob". Run "theme-book --help" for usage.\n']);
    expect(runIn(empty, ["--human", "--help"]).status).toBe(0);
  });
});
