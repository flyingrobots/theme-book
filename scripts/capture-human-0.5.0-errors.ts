/**
 * Captures 0.5.0's stderr, stdout and exit status for every case in
 * test/fixtures/human-0.5.0/errors/cases.json, the goldens `--human` is held to on its error paths
 * (Baker Street theme-book#37, R-18 route A).
 *
 *   git worktree add --detach <dir> f8ffd31 && (cd <dir> && bun install)
 *   bun scripts/capture-human-0.5.0-errors.ts <dir>
 *
 * Each case runs 0.5.0's src/cli.ts in a fresh temporary working directory with relative paths,
 * so its messages name no absolute path but that directory's; that one is written as `<cwd>`.
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

interface Case {
  name: string;
  args: string[];
  files?: Record<string, string>;
  preload?: string;
}

const old = process.argv[2];
if (!old || !existsSync(join(old, "src", "cli.ts"))) {
  console.error("usage: bun scripts/capture-human-0.5.0-errors.ts <a checkout of theme-book 0.5.0>");
  process.exit(2);
}
const oldVersion = (JSON.parse(readFileSync(join(old, "package.json"), "utf8")) as { version: string }).version;
if (oldVersion !== "0.5.0") {
  console.error(`the checkout is theme-book ${oldVersion}, not 0.5.0`);
  process.exit(2);
}

const ROOT = resolve(import.meta.dir, "..");
const FIX = join(ROOT, "test", "fixtures", "human-0.5.0");
const OUT = join(FIX, "errors");
const manifest = JSON.parse(readFileSync(join(OUT, "cases.json"), "utf8")) as { usage: Case[]; run: Case[] };

const statuses: Record<string, number> = {};
for (const [kind, c] of [...manifest.usage.map((c) => ["usage", c] as const), ...manifest.run.map((c) => ["run", c] as const)]) {
  const made = mkdtempSync(join(tmpdir(), "theme-book-0.5.0-"));
  const cwd = realpathSync(made);
  try {
    for (const [to, from] of Object.entries(c.files ?? {})) {
      mkdirSync(dirname(join(cwd, to)), { recursive: true });
      copyFileSync(join(FIX, from), join(cwd, to));
    }
    const command = ["bun", join(old, "src", "cli.ts")];
    if (c.preload) {
      // 0.5.0 has no fault-injection fixture; the current one mocks ../../src/books relative to itself.
      const preload = join(old, "test", "fixtures", c.preload);
      copyFileSync(join(ROOT, "test", "fixtures", c.preload), preload);
      command.splice(1, 0, "--preload", preload);
    }
    const r = Bun.spawnSync([...command, ...c.args], { cwd, stdout: "pipe", stderr: "pipe" });
    const normal = (s: string) => s.replaceAll(cwd, "<cwd>").replaceAll(made, "<cwd>");
    const stdout = normal(r.stdout.toString()), stderr = normal(r.stderr.toString());
    if (kind === "usage" && stdout !== "") throw new Error(`${c.name}: 0.5.0 wrote to stdout on a usage error`);
    writeFileSync(join(OUT, `${c.name}.stderr.txt`), stderr);
    if (stdout !== "") writeFileSync(join(OUT, `${c.name}.stdout.txt`), stdout);
    statuses[c.name] = r.exitCode;
  } finally {
    rmSync(made, { recursive: true, force: true });
  }
}
writeFileSync(join(OUT, "status-0.5.0.json"), JSON.stringify(statuses, null, 2) + "\n");
console.error(`captured ${Object.keys(statuses).length} cases from ${old}`);
