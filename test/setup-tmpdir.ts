/**
 * Test preload (bunfig.toml): give the whole run a temporary directory of its own, so every process
 * the tests spawn works in a small, fresh directory rather than a shared system one that other
 * programs may have filled (theme-book#77). The directory is removed after the run.
 *
 * Bun reads TMPDIR once at startup: `os.tmpdir()` inside this process keeps the system directory
 * (it is read-only), and `Bun.spawn`/`Bun.spawnSync` pass children the startup environment unless
 * given one. So the preload sets `process.env.TMPDIR` (which `node:child_process` passes on) and
 * wraps Bun's two spawn functions to add it, unless a test sets TMPDIR itself.
 */
import { afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

const runDir = mkdtempSync(join(tmpdir(), "theme-book-test-"));
process.env.TMPDIR = runDir;

type Env = Record<string, string | undefined>;
const withRunTmp = (env: Env | undefined): Env => {
  const base = env ?? process.env;
  return base.TMPDIR !== undefined && base !== process.env ? base : { ...base, TMPDIR: runDir };
};

/** Add the run's TMPDIR to a spawn call's options, in either of Bun's call forms. */
function patchArgs(args: unknown[]): unknown[] {
  const [first, second, ...rest] = args;
  if (Array.isArray(first)) {
    const opts = (typeof second === "object" && second !== null ? second : {}) as { env?: Env };
    return [first, { ...opts, env: withRunTmp(opts.env) }, ...rest];
  }
  if (typeof first === "object" && first !== null) {
    const opts = first as { env?: Env };
    return [{ ...opts, env: withRunTmp(opts.env) }, second, ...rest];
  }
  return args;
}

const spawnSync = Bun.spawnSync;
const spawn = Bun.spawn;
Object.assign(Bun, {
  spawnSync: (...args: unknown[]) => Reflect.apply(spawnSync, Bun, patchArgs(args)),
  spawn: (...args: unknown[]) => Reflect.apply(spawn, Bun, patchArgs(args)),
});

// A preload's afterAll runs once, after every test file (bun test does not fire process "exit").
afterAll(() => {
  // Remove only the directory made above, checked by name, never a path from elsewhere.
  if (basename(runDir).startsWith("theme-book-test-")) rmSync(runDir, { recursive: true, force: true });
});
