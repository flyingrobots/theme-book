/**
 * The suite runs in a temporary directory of its own (theme-book#77): a shared system temp
 * directory cluttered by other programs made every spawned CLI slow enough to time out.
 */
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { basename } from "node:path";

describe("the test run's temporary directory", () => {
  test("is one made for this run, which spawned processes inherit", () => {
    // Oracle: test/setup-tmpdir.ts names the run's directory theme-book-test-<random>.
    const dir = process.env.TMPDIR ?? "";
    expect(basename(dir)).toMatch(/^theme-book-test-/);
    expect(existsSync(dir)).toBe(true);
    const child = Bun.spawnSync(["sh", "-c", 'printf %s "$TMPDIR"']).stdout.toString();
    expect(child).toBe(dir);
  });

  test("reaches a process spawned with an environment of the test's own", () => {
    const child = Bun.spawnSync(["sh", "-c", 'printf %s "$TMPDIR"'], { env: { PATH: process.env.PATH ?? "" } });
    expect(child.stdout.toString()).toBe(process.env.TMPDIR ?? "");
  });
});
