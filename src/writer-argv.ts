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

/** Not implemented yet: the red commit's stub. */
export function splitLikeWriter(_args: readonly string[], _commands: readonly string[]): WriterArgv {
  throw new Error("not implemented");
}
