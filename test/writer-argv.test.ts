/**
 * splitLikeWriter agrees with the Parley-vous writer's own reading of a command line (Baker Street
 * theme-book#37, R-18 route A1). Oracle: the vendored writer's `main`, run on the same arguments,
 * reporting what it hands the `resolved` hook, or that it ran discovery, or that it found no command.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineTool, main } from "parley-vous/write";
import { splitLikeWriter } from "../src/writer-argv";

const COMMANDS = ["suggest", "theme", "audit"] as const;
const EFFECTS = { reads: [], writes: [], network: false, idempotent: true };
const spec = defineTool({
  name: "argv-probe",
  version: "1.0.0",
  commands: Object.fromEntries(COMMANDS.map((c) => [c, { intent: c, effects: EFFECTS, emits: [] }])),
  retention: { count: 5 },
});

type Reading = { outcome: "resolved"; command: string; rest: string[]; human: boolean } | { outcome: "unknown-command" } | { outcome: "discovery" };

/** What the writer did with `args`: the interpretation it asked for, or why it asked for none. */
async function writerReading(args: string[]): Promise<Reading> {
  const dir = mkdtempSync(join(tmpdir(), "theme-book-argv-"));
  try {
    let asked: { command: string; rest: string[] } | undefined;
    let stderr = "";
    await main(spec, ["argv-probe", ...args], () => {}, {
      cwd: dir,
      home: dir,
      env: { XDG_STATE_HOME: join(dir, "state") },
      history: null,
      stdout: { write() {} },
      stderr: { write(line: string) { stderr += line; } },
      resolved: (rest, command) => {
        asked = { command, rest: [...rest] };
        throw new Error("stop here");
      },
    });
    if (asked) return { outcome: "resolved", ...asked, human: stderr.startsWith("startup failed ") };
    if (stderr.includes("startup.unknown_command")) return { outcome: "unknown-command" };
    return { outcome: "discovery" };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** What splitLikeWriter says the writer will do with `args`, in the same terms. */
function ourReading(args: string[]): Reading {
  const s = splitLikeWriter(args, COMMANDS);
  if (s.discovery) return { outcome: "discovery" };
  if (s.command === undefined) return { outcome: "unknown-command" };
  return { outcome: "resolved", command: s.command, rest: [...s.rest], human: s.human };
}

const NAMED: string[][] = [
  ["suggest", "--seed", "#2563eb", "--human"],
  ["--human", "theme", "--seed", "#2563eb"],
  ["theme", "--seed", "#2563eb", "--", "--human", "--bogus"],
  ["--", "theme"],
  ["frob", "--human"],
  ["--humanize", "--dry-run"],
  ["audit", "--help"],
  ["audit", "x.css", "--", "--help"],
  ["theme", "--", "--", "suggest"],
  ["-h"],
  [],
];

describe("splitLikeWriter reads a command line as the writer does", () => {
  test.each(NAMED.map((a) => [JSON.stringify(a), a] as const))("%s", async (_name, args) => {
    expect(ourReading(args)).toEqual(await writerReading(args));
  });

  test("on generated command lines", async () => {
    // A fixed seed for CI; THEME_BOOK_ARGV_SEED replays or varies it.
    const seed = Number(process.env.THEME_BOOK_ARGV_SEED ?? "20261128");
    let state = seed >>> 0;
    const next = (n: number): number => {
      // mulberry32
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return (((t ^ (t >>> 14)) >>> 0) % n);
    };
    const tokens = ["--human", "--humanize", "--dry-run", "--schema", "--help", "-h", "--", "suggest", "theme", "audit", "frob", "help", "--seed", "#fff", "--seed=#000", "-x", ""];
    const seen: Record<string, number> = { resolved: 0, "unknown-command": 0, discovery: 0 };
    for (let i = 0; i < 300; i++) {
      const args = Array.from({ length: next(7) }, () => tokens[next(tokens.length)]!);
      const theirs = await writerReading(args);
      expect(ourReading(args), `seed ${seed}, case ${i}: ${JSON.stringify(args)} (replay: THEME_BOOK_ARGV_SEED=${seed} bun test test/writer-argv.test.ts)`).toEqual(theirs);
      seen[theirs.outcome]!++;
    }
    // Every outcome is exercised, so the agreement is not 300 copies of one case.
    expect(Object.values(seen).every((n) => n >= 20), JSON.stringify(seen)).toBe(true);
  });
});

test("a line with no command, and one whose first argument names none (R-37)", () => {
  const none = splitLikeWriter(["--human"], COMMANDS);
  expect([none.command, none.unknown]).toEqual([undefined, undefined]);
  expect(splitLikeWriter(["--human", "frob"], COMMANDS).unknown).toBe("frob");
});
