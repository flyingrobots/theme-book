/**
 * The suite runs in a temporary directory of its own (theme-book#77): a shared system temp
 * directory cluttered by other programs made every spawned CLI slow enough to time out.
 */
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename } from "node:path";

describe("the test run's temporary directory", () => {
  test("is one made for this run, which tmpdir() and spawned processes inherit", () => {
    // Oracle: test/setup-tmpdir.ts names the run's directory theme-book-test-<random>.
    const dir = process.env.TMPDIR ?? "";
    expect(basename(dir)).toMatch(/^theme-book-test-/);
    expect(existsSync(dir)).toBe(true);
    expect(tmpdir()).toBe(dir);
    const child = Bun.spawnSync(["sh", "-c", 'printf %s "$TMPDIR"']).stdout.toString();
    expect(child).toBe(dir);
  });
});
