#!/usr/bin/env bun
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ExtensionError, loadBookExtension, type BookExtension } from "./extension";
import {
  buildThemeBook,
  suggestCompanionColors,
  type ThemePreset,
} from "./books";
import {
  evaluateAudit,
  parseTokensFromText,
  type AuditReport,
  type AuditStandard,
} from "./audit";
import {
  formatAuditText,
  formatSuggestText,
  renderThemeOutput,
  type RenderOutputFormat,
} from "./render";
import { parseToOklch, type GeneratorKind, type Mood } from "./palette";
import type { SuggestResult } from "./books";
import { defineTool, main as parleyMain, type Run } from "./parley";
import { splitLikeWriter } from "./writer-argv";
import pkg from "../package.json" with { type: "json" };
import SUGGEST_SCHEMA from "../schemas/theme-book.suggest.result.schema.json" with { type: "json" };
import THEME_SCHEMA from "../schemas/theme-book.theme.result.schema.json" with { type: "json" };
import AUDIT_SCHEMA from "../schemas/theme-book.audit.report.schema.json" with { type: "json" };
import MAP_SCHEMA from "../schemas/theme-book.map.result.schema.json" with { type: "json" };
import { DialectError, readDialect, type LoadedDialect } from "./map/dialect";
import { SHIPPED_DIALECTS } from "./map/shipped";
import { buildTokenMap, serializeTokenMap, type TokenMap } from "./map/token-map";
import { formatMapText, formatMapWarning, refusalDiagnostic, warningDiagnostic, warningLists } from "./map/report";

const VALID_MOODS = new Set<Mood>(["neutral", "muted", "vivid", "editorial", "high-contrast", "freak", "corporate"]);
const VALID_GENERATORS = new Set<GeneratorKind>(["oklch", "poline", "rampensau"]);
const VALID_PRESETS = new Set<ThemePreset>(["shadcn", "semantic", "slide-deck"]);
const VALID_FORMATS = new Set<RenderOutputFormat>(["css", "json", "w3-tokens", "svg"]);
const VALID_STANDARDS = new Set<AuditStandard>(["wcag-aa", "wcag-aaa", "apca"]);

/** A usage error. Thrown before the bootstrap line, it is a startup failure: exit 3 (Parley-vous spec §3.2). */
class UsageError extends Error {}

function fail(msg: string): never {
  throw new UsageError(msg);
}

/**
 * A colour, refused before the bootstrap line when culori cannot read it, with the parser's own
 * message (`Invalid CSS color: "<value>"`), which is what 0.5.0 printed.
 */
function readableColour(value: string): string {
  try {
    parseToOklch(value);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
  return value;
}

/**
 * Writes all of `text` to a file descriptor, waiting out a full pipe. `--human` prose that 0.5.0
 * put on stderr goes this way: the writer chooses one stream per record, and theme's one result
 * record is on stdout. Returns false when the descriptor cannot be written.
 */
function writeAll(fd: number, text: string): boolean {
  const buf = Buffer.from(text, "utf8");
  const pause = new Int32Array(new SharedArrayBuffer(4));
  let off = 0;
  while (off < buf.length) {
    try {
      off += writeSync(fd, buf, off, buf.length - off);
    } catch (e) {
      if (typeof e === "object" && e !== null && "code" in e && e.code === "EAGAIN") {
        Atomics.wait(pause, 0, 0, 1);
        continue;
      }
      return false;
    }
  }
  return true;
}

function evalUsage(): string {
  return `theme-book eval <script.ts | -> [-- ...args]

Runs a script with design-book, poline, rampensau and culori preloaded. The script's output is its own:
eval hands it stdout and stderr, so eval alone does not write Parley-vous lines.
`;
}

interface FlagSchema {
  valueFlags: Set<string>;
  boolFlags: Set<string>;
}

const COMMAND_SCHEMAS: Record<string, FlagSchema> = {
  suggest: {
    valueFlags: new Set(["seed", "surface", "polarity", "mood", "generator", "count"]),
    boolFlags: new Set(),
  },
  theme: {
    valueFlags: new Set(["seed", "preset", "mood", "generator", "standard", "format", "out", "book", "book-sha256"]),
    boolFlags: new Set(["hex", "native", "audit"]),
  },
  audit: {
    valueFlags: new Set(["standard"]),
    boolFlags: new Set(["fix", "strict-borders", "charts-advisory"]),
  },
  map: {
    valueFlags: new Set(["dialect", "out"]),
    boolFlags: new Set(),
  },
};

/** A `--dialect` value that is a dialect's name names a shipped dialect; anything else is a path. */
const DIALECT_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** The dialects `--dialect` names, in order: each a shipped dialect by name or a dialect file by path. */
function loadNamedDialects(values: readonly string[]): { dialects: LoadedDialect[]; paths: string[] } {
  const dialects: LoadedDialect[] = [];
  const paths: string[] = [];
  for (const value of values) {
    if (DIALECT_NAME.test(value)) {
      const shipped = SHIPPED_DIALECTS.find((d) => d.dialect.name === value);
      if (shipped === undefined) {
        const names = SHIPPED_DIALECTS.map((d) => d.dialect.name);
        fail(`no shipped dialect is named "${value}" (${names.length === 0 ? "none ships yet" : `shipped: ${names.join(", ")}`}); give a dialect file by its path, such as ./${value}.json`);
      }
      dialects.push(shipped);
      continue;
    }
    if (!existsSync(value)) fail(`dialect file not found: ${value}`);
    try {
      dialects.push(readDialect(new Uint8Array(readFileSync(value)), value));
    } catch (e) {
      fail(e instanceof DialectError ? e.message : `cannot read dialect ${value}: ${e instanceof Error ? e.message : String(e)}`);
    }
    paths.push(value);
  }
  const seen = new Set<string>();
  for (const d of dialects) {
    if (seen.has(d.dialect.name)) fail(`two dialects are named "${d.dialect.name}"; a token map could not say which one decided a role`);
    seen.add(d.dialect.name);
  }
  return { dialects, paths };
}

function parseFlags(
  args: string[],
  schema: FlagSchema,
): {
  positionals: string[];
  flags: Record<string, string[]>;
  booleans: Set<string>;
} {
  const positionals: string[] = [];
  const flags: Record<string, string[]> = {};
  const booleans = new Set<string>();

  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--") {
      positionals.push(...args.slice(i + 1));
      break;
    }
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq !== -1) {
        const k = a.slice(2, eq);
        const v = a.slice(eq + 1);
        if (!schema.valueFlags.has(k)) {
          fail(`unknown option "--${k}"`);
        }
        (flags[k] ??= []).push(v);
      } else {
        const k = a.slice(2);
        if (schema.boolFlags.has(k)) {
          booleans.add(k);
        } else if (schema.valueFlags.has(k)) {
          const next = args[i + 1];
          if (next === undefined) fail(`--${k} requires a value`);
          (flags[k] ??= []).push(next);
          i++;
        } else {
          fail(`unknown option "--${k}"`);
        }
      }
    } else if (a.startsWith("-") && a.length > 1) {
      fail(`unknown option "${a}"`);
    } else {
      positionals.push(a);
    }
  }
  return { positionals, flags, booleans };
}

function getOne(flags: Record<string, string[]>, key: string): string | undefined {
  const arr = flags[key];
  return arr && arr.length > 0 ? arr[arr.length - 1] : undefined;
}

async function runEval(args: string[]): Promise<number> {
  const target = args[0];
  if (!target || target === "-h" || target === "--help") {
    process.stdout.write(evalUsage());
    return 0;
  }
  const rest = args.slice(1);
  const preload = resolve(import.meta.dir, "eval-preload.ts");

  let scriptPath = target;
  let tempDir: string | undefined;

  if (target === "-") {
    const stdinText = await new Response(Bun.stdin.stream()).text();
    tempDir = mkdtempSync(join(tmpdir(), "theme-book-eval-"));
    scriptPath = join(tempDir, "stdin-script.ts");
    writeFileSync(scriptPath, stdinText, "utf8");
  } else if (!existsSync(target)) {
    console.error(`theme-book: eval script not found: ${target}`);
    return 2;
  }

  try {
    const proc = Bun.spawnSync(["bun", "--preload", preload, scriptPath, ...rest], {
      cwd: process.cwd(),
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    });
    return proc.exitCode;
  } finally {
    if (tempDir) {
      rmSync(tempDir, { recursive: true, force: true });
    }
  }
}


/** One command's interpretation: what enters `inv` (`resolved`), its declared inputs, and what the handler runs. */
interface Interpretation {
  resolved: Record<string, unknown>;
  inputs: { path: string; role: string }[];
  run: (run: Run) => void | Promise<void>;
}

const RESULT = (id: string) => ({ id, version: "1.0.0" });

async function interpret(command: string, args: string[], human: boolean): Promise<Interpretation> {
  const schema = COMMAND_SCHEMAS[command];
  if (!schema) fail(`unknown command "${command}"`);
  const { positionals, flags, booleans } = parseFlags(args, schema);

  // Every check runs in 0.5.0's order, so a line with several mistakes is refused for the one 0.5.0
  // named: the colours, which 0.5.0 met only when it built, come last.
  if (command === "suggest") {
    const seeds = [...(flags.seed ?? []), ...positionals];
    if (seeds.length === 0) fail("suggest requires at least one --seed <color>");
    const mood = (getOne(flags, "mood") ?? "neutral") as Mood;
    if (!VALID_MOODS.has(mood)) fail(`invalid --mood "${mood}"`);
    if (mood === "corporate" || mood === "freak") {
      fail(`--mood ${mood} builds a whole shadcn theme from a palette; use \`theme-book theme --preset shadcn --mood ${mood}\`, not suggest`);
    }
    const generator = (getOne(flags, "generator") ?? "oklch") as GeneratorKind;
    if (!VALID_GENERATORS.has(generator)) fail(`invalid --generator "${generator}"`);
    const polarity = getOne(flags, "polarity");
    if (polarity && polarity !== "light" && polarity !== "dark") fail(`invalid --polarity "${polarity}" (expected light or dark)`);
    const count = Number(getOne(flags, "count") ?? "8");
    if (!Number.isFinite(count) || count < 1) fail("invalid --count");
    seeds.forEach(readableColour);
    // An empty --surface is no surface, as 0.5.0 took it.
    const surfaceFlag = getOne(flags, "surface");
    const surface = surfaceFlag === undefined || surfaceFlag === "" ? undefined : readableColour(surfaceFlag);
    return {
      resolved: { seeds, surface: surface ?? null, polarity: polarity ?? null, mood, generator, count },
      inputs: [],
      run: (run) => {
        const suggestion = suggestCompanionColors({ seeds, surface, polarity: polarity as "light" | "dark" | undefined, mood, generator, count });
        run.result({ event: "result", suggestion: plain(suggestion) }, RESULT("theme-book.suggest.result"));
      },
    };
  }

  if (command === "theme") {
    const seeds = [...(flags.seed ?? []), ...positionals];
    if (seeds.length === 0) fail("theme requires at least one --seed <color>");
    const bookPath = getOne(flags, "book");
    const bookSha256 = getOne(flags, "book-sha256");
    if (bookSha256 !== undefined) {
      if (bookPath === undefined) fail("--book-sha256 requires --book");
      if (!/^[0-9a-f]{64}$/i.test(bookSha256)) fail(`--book-sha256 must be 64 hex digits, got ${JSON.stringify(bookSha256)}`);
    }
    let extension: BookExtension | undefined;
    if (bookPath !== undefined) {
      if (bookPath.trim() === "") fail("--book requires a file path");
      try {
        extension = await loadBookExtension(bookPath, { sha256: bookSha256 });
      } catch (e) {
        fail(e instanceof Error ? e.message : String(e));
      }
    }
    // With --book and no --preset, the extension's parent decides the preset.
    const preset = (getOne(flags, "preset") ?? extension?.extends.preset ?? "shadcn") as ThemePreset;
    if (!VALID_PRESETS.has(preset)) fail(`invalid --preset "${preset}"`);
    const mood = (getOne(flags, "mood") ?? "neutral") as Mood;
    if (!VALID_MOODS.has(mood)) fail(`invalid --mood "${mood}"`);
    if ((mood === "freak" || mood === "corporate") && preset !== "shadcn") fail(`--mood ${mood} has rules for --preset shadcn only, not "${preset}"`);
    const generator = (getOne(flags, "generator") ?? "oklch") as GeneratorKind;
    if (!VALID_GENERATORS.has(generator)) fail(`invalid --generator "${generator}"`);
    const format = (getOne(flags, "format") ?? "css") as RenderOutputFormat;
    if (!VALID_FORMATS.has(format)) fail(`invalid --format "${format}"`);
    const standard = getOne(flags, "standard");
    if (standard && !VALID_STANDARDS.has(standard as AuditStandard)) fail(`invalid --standard "${standard}"`);
    seeds.forEach(readableColour);
    const hex = booleans.has("hex"), native = booleans.has("native"), audit = booleans.has("audit");
    const out = getOne(flags, "out");
    // The theme is built here, before the bootstrap line, so that an extension's failure is a
    // usage error (exit 3). Every other input was checked above, so any other throw is the
    // engine's defect: it is held and rethrown in the handler, after the bootstrap line, where the
    // writer reports it as uncaught.exception (exit 2) rather than as the caller's mistake.
    let built: ReturnType<typeof buildThemeBook> | undefined;
    let crash: unknown;
    try {
      built = buildThemeBook({ seeds, preset, mood, generator, standard: standard as AuditStandard | undefined, hexOutput: hex, nativeOutput: native, extension });
    } catch (e) {
      if (e instanceof ExtensionError) fail(e.message);
      crash = e;
    }
    return {
      resolved: { seeds, preset, mood, generator, standard: standard ?? null, format, hex, native, audit, out: out ?? null, book: bookPath ?? null, bookSha256: bookSha256 ?? null },
      inputs: bookPath === undefined ? [] : [{ path: bookPath, role: "book" }],
      run: (run) => {
        if (built === undefined) throw crash;
        const rendered = renderThemeOutput(built, format, { hex, native });
        const record: Record<string, unknown> = { event: "result", format, preset, mood };
        // With --human, theme keeps 0.5.0's streams: the theme on stdout, and on stderr the note
        // naming the --out file, or the audit when the theme is on stdout.
        let stderrOk = true;
        // A dry run writes nothing: the theme it would have written travels as `text`.
        if (out && !run.dryRun) {
          try {
            writeFileSync(out, rendered, "utf8");
          } catch (e) {
            run.error({
              code: "out.unwritable",
              // The error's own message, which names the path: under --human, 0.5.0's line.
              problem: e instanceof Error ? e.message : String(e),
              remedy: "pass an --out path in a directory that exists and that you can write",
            });
            return;
          }
          record.path = out;
          if (human) stderrOk = writeAll(2, `theme-book: wrote ${format} theme to ${out}\n`);
        } else {
          record.text = rendered;
        }
        if (audit) record.audit = plain(built.audit);
        run.result(record, RESULT("theme-book.theme.result"));
        if (human && audit && record.text !== undefined) stderrOk = writeAll(2, "\n" + formatAuditText(built.audit)) && stderrOk;
        if (!stderrOk) run.end(4); // stderr could not be written: an output failure (spec §3.4)
        else if (audit && built.audit.exitCode !== 0) run.end(built.audit.exitCode);
      },
    };
  }

  if (command === "map") {
    const stylesheet = positionals[0];
    if (!stylesheet) fail("map requires a <stylesheet.css> argument");
    if (positionals.length > 1) fail(`map takes one stylesheet, and was given ${positionals.length}`);
    const dialectValues = flags.dialect ?? [];
    const { dialects, paths } = loadNamedDialects(dialectValues);
    const out = getOne(flags, "out");
    return {
      resolved: { stylesheet, dialects: dialectValues, out: out ?? null },
      inputs: [{ path: stylesheet, role: "stylesheet" }, ...paths.map((path) => ({ path, role: "dialect" }))],
      run: (run) => {
        let bytes: Buffer;
        try {
          bytes = run.readInput(stylesheet);
        } catch (e) {
          run.error({
            code: "input.not_found",
            problem: `no stylesheet can be read at ${stylesheet}: ${e instanceof Error ? e.message : String(e)}`,
            remedy: "pass the path of a CSS file that exists",
          });
          // A reported error ends the run with 2 (Parley-vous spec §3.4 keeps 3 for startup).
          return;
        }
        const outcome = buildTokenMap({ bytes: new Uint8Array(bytes), path: stylesheet, named: dialects, shipped: SHIPPED_DIALECTS });
        if (!outcome.ok) {
          run.error(refusalDiagnostic(outcome.refusal, stylesheet));
          // A reported error ends the run with 2 (Parley-vous spec §3.4 keeps 3 for startup).
          return;
        }
        for (const w of outcome.warnings) run.warning(warningDiagnostic(w));
        const record: Record<string, unknown> = { event: "result", stylesheet };
        if (out && !run.dryRun) {
          try {
            writeFileSync(out, serializeTokenMap(outcome.tokenMap), "utf8");
          } catch (e) {
            run.error({ code: "out.unwritable", problem: e instanceof Error ? e.message : String(e), remedy: "pass an --out path in a directory that exists and that you can write" });
            return;
          }
          record.path = out;
        } else {
          record.token_map = plain(outcome.tokenMap);
        }
        record.warnings = warningLists(outcome.warnings);
        run.result(record, RESULT("theme-book.map.result"));
      },
    };
  }

  // audit
  const filePath = positionals[0];
  if (!filePath) fail("audit requires a <file.css|file.json> argument");
  if (positionals.length > 1) fail(`audit takes one file, and was given ${positionals.length}`);
  if (!existsSync(filePath)) fail(`file not found: ${filePath}`);
  const standard = (getOne(flags, "standard") ?? "wcag-aa") as AuditStandard;
  if (!VALID_STANDARDS.has(standard)) fail(`invalid --standard "${standard}"`);
  const content = readFileSync(filePath, "utf8");
  let parsedModes: ReturnType<typeof parseTokensFromText>;
  try {
    parsedModes = parseTokensFromText(content, filePath);
  } catch (err) {
    fail(`failed to parse ${filePath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  const fix = booleans.has("fix"), strictBorders = booleans.has("strict-borders"), chartsAdvisory = booleans.has("charts-advisory");
  return {
    resolved: { file: filePath, standard, fix, strictBorders, chartsAdvisory },
    inputs: [{ path: filePath, role: "tokens" }],
    run: (run) => {
      const report = evaluateAudit(parsedModes, { standard, withFixes: fix, strictBorders, chartsAdvisory });
      run.result({ event: "result", file: filePath, report: plain(report) }, RESULT("theme-book.audit.report"));
      if (report.exitCode !== 0) run.end(report.exitCode);
    },
  };
}

/** The value as JSON holds it: what a consumer of the line will parse. */
function plain<T>(value: T): unknown {
  return JSON.parse(JSON.stringify(value));
}

const EFFECTS_NONE = { reads: [], writes: [], network: false, idempotent: true };

/** The writer's prefix on an uncaught exception's problem (parley-vous src/write/tool.ts, `reportUncaught`). */
const UNCAUGHT_PREFIX = /^uncaught [^\s:]*(?: during discovery)?: /;

const tool = defineTool({
  name: "theme-book",
  version: pkg.version,
  commands: {
    suggest: {
      intent: "Suggest contrast-checked companion colours for one or more seed colours",
      effects: EFFECTS_NONE,
      emits: [{ ...RESULT("theme-book.suggest.result"), schema: SUGGEST_SCHEMA }],
    },
    theme: {
      intent: "Compile a light and dark colour theme from seed colours, optionally audited, inline or to --out",
      effects: { reads: ["<--book>"], writes: ["<--out>"], network: false, idempotent: true },
      emits: [{ ...RESULT("theme-book.theme.result"), schema: THEME_SCHEMA }],
    },
    audit: {
      intent: "Audit a CSS or JSON token file's colour contrast against WCAG or APCA",
      effects: { reads: ["<file>"], writes: [], network: false, idempotent: true },
      emits: [{ ...RESULT("theme-book.audit.report"), schema: AUDIT_SCHEMA }],
    },
    map: {
      intent:
        "Read a stylesheet and write its token map: each token's colour per mode and the role --dialect files or the keyword ladder give it. " +
        "Errors input.not_found, input.not_css, input.no_tokens (exit 2); warnings token.unmapped, role.unfilled, token.unresolved",
      effects: { reads: ["<stylesheet>", "<--dialect>"], writes: ["<--out>"], network: false, idempotent: true },
      emits: [{ ...RESULT("theme-book.map.result"), schema: MAP_SCHEMA }],
    },
  },
  retention: { count: 50 },
  // --human is 0.5.0's prose byte for byte: the renderer's text is written as it is
  // (flyingrobots/parley-vous#235), so it answers for every line a run can write after the
  // bootstrap line. A usage error never reaches the writer under --human: cli() refuses it first.
  humanVerbatim: true,
  human: (line) => {
    // 0.5.0 said nothing on starting or ending; a failure shows in its own error line or in the
    // audit's [FAIL], and the exit status. The receipt is not named (documented in the CLI reference).
    if (line.event === "run" || line.event === "end") return "";
    // map's warnings are theme-book lines; every other warning is the writer's own, such as a
    // relocated receipt, which 0.5.0 had no receipt for and printed nothing of the kind.
    if (line.event === "warning") return formatMapWarning(String(line.code), String(line.problem)) ?? "";
    if (line.event === "error") {
      // An output failure, such as a closed pipe: 0.5.0 printed nothing, and the exit status (4) says it.
      if (line.code === "sink.write_failed" || line.code === "sink.sidecar_failed") return "";
      // 0.5.0's diagnostics were "theme-book: <message>" on stderr. A crash is the writer's
      // "uncaught <Name>: <message>", of which 0.5.0 printed the message alone.
      const problem = String(line.problem);
      return `theme-book: ${line.code === "uncaught.exception" ? problem.replace(UNCAUGHT_PREFIX, "") : problem}\n`;
    }
    if (line.event !== "result") return null; // discovery lines: the writer's default rendering
    const id = (line._schema as { id: string }).id;
    if (id === "theme-book.suggest.result") return formatSuggestText(line.suggestion as SuggestResult);
    if (id === "theme-book.audit.report") return formatAuditText(line.report as AuditReport);
    if (id === "theme-book.map.result") {
      return formatMapText(String(line.stylesheet), line.token_map as TokenMap | undefined, line.warnings as Record<string, string[]>, line.path as string | undefined);
    }
    if (id === "theme-book.theme.result") {
      // As 0.5.0 printed it: the theme alone when it is on stdout (the handler writes the audit
      // to stderr), and with --out the audit, or nothing (the handler writes the note to stderr).
      if (typeof line.text === "string") return line.text;
      return line.audit ? "\n" + formatAuditText(line.audit as AuditReport) : "";
    }
    return null;
  },
});

async function cli(): Promise<number> {
  const argv = process.argv.slice(2);
  if (argv[0] === "eval") return runEval(argv.slice(1));
  const args = argv.length === 0 || argv[0] === "help" ? ["--help"] : argv;
  const split = splitLikeWriter(args, Object.keys(COMMAND_SCHEMAS));
  const human = split.human;
  // `resolved` runs first, before the bootstrap line, so a usage error is a startup failure (exit 3);
  // `inputs` and the handler reuse that one interpretation.
  let current: { key: string; value: Interpretation } | undefined;
  const interpreted = async (rest: string[], command: string): Promise<Interpretation> => {
    const key = JSON.stringify([command, rest]);
    if (current?.key !== key) current = { key, value: await interpret(command, rest, human) };
    return current.value;
  };
  // Under --human a usage error prints 0.5.0's "theme-book: <message>", so the arguments are
  // interpreted here, before the writer, which would print its own startup line and may already
  // have made .parley-vous/. The writer's split is used, so its `resolved` call below finds this
  // interpretation and nothing runs twice. A --book extension therefore runs before the writer's
  // console capture starts (docs/topics/cli, Table 3). Exit 3 whether or not stderr takes the line.
  if (human && !split.discovery) {
    if (split.command === undefined) {
      // 0.5.0 took any first argument as a command, and a bare `theme-book` printed usage; it had no
      // "no command" error. The line keeps 0.5.0's template, in the writer's words for the fault.
      writeAll(2, split.unknown !== undefined
        ? `theme-book: unknown command "${split.unknown}". Run "theme-book --help" for usage.\n`
        : `theme-book: no command named. Run "theme-book --help" for usage.\n`);
      return 3;
    }
    {
      try {
        await interpreted([...split.rest], split.command);
      } catch (e) {
        writeAll(2, `theme-book: ${e instanceof Error ? e.message : String(e)}\n`);
        return 3;
      }
    }
  }
  return parleyMain(tool, ["theme-book", ...args], async (run) => {
    if (!current) throw new Error("the handler ran before its arguments were interpreted");
    await current.value.run(run);
  }, {
    resolved: async (rest, command) => (await interpreted(rest, command)).resolved,
    inputs: async (rest, command) => (await interpreted(rest, command)).inputs,
  });
}

process.exit(await cli());
