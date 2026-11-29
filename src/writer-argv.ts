/**
 * How the Parley-vous writer reads a command line, restated so that `cli()` can interpret the
 * arguments under `--human` before the writer runs (Baker Street theme-book#37, R-18 route A1).
 * test/writer-argv.test.ts checks that this agrees with the writer's own `main`.
 */

/** A command line as the writer splits it. */
export interface WriterArgv {
  /** `--human` or `--humanize` before the first `--`. */
  readonly human: boolean;
  /** `--schema`, `--help` or `-h` before the first `--`: the writer prints discovery lines and interprets nothing. */
  readonly discovery: boolean;
  /** The command the writer runs, or undefined when it has none. */
  readonly command: string | undefined;
  /** The first argument left once the writer's flags are set aside, when it names no command. */
  readonly unknown: string | undefined;
  /** The arguments the writer hands the tool's hooks: the rest of the line, the first `--` removed. */
  readonly rest: readonly string[];
}

/** The writer's own flags (parley-vous src/write/tool.ts, `OWN_FLAGS`). */
const OWN_FLAGS = new Set(["--human", "--humanize", "--dry-run", "--schema", "--help", "-h"]);

/**
 * Splits `args` (the command line after the program's name) as the writer's `main` does: its own
 * flags count only before the first `--`, which is removed; once they are set aside, the first
 * remaining argument before that `--` is the command if it names one (or the only command, when
 * the tool has one), and everything else, in order, is the tool's.
 */
export function splitLikeWriter(args: readonly string[], commands: readonly string[]): WriterArgv {
  const dash = args.indexOf("--");
  const own = dash === -1 ? args : args.slice(0, dash);
  const after = dash === -1 ? [] : args.slice(dash + 1);
  const human = own.some((a) => a === "--human" || a === "--humanize");
  const discovery = own.some((a) => a === "--schema" || a === "--help" || a === "-h");
  const left = own.filter((a) => !OWN_FLAGS.has(a));
  const first = left[0];
  const named = first !== undefined && commands.includes(first);
  const command = named ? first : commands.length === 1 ? commands[0] : undefined;
  return {
    human,
    discovery,
    command,
    unknown: command === undefined ? first : undefined,
    rest: [...(named ? left.slice(1) : left), ...after],
  };
}
