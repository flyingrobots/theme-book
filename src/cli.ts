#!/usr/bin/env bun
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
import type { GeneratorKind, Mood } from "./palette";
import type { SuggestResult } from "./books";
import { defineTool, main as parleyMain, type Run } from "./parley";
import pkg from "../package.json" with { type: "json" };
import SUGGEST_SCHEMA from "../schemas/theme-book.suggest.result.schema.json" with { type: "json" };
import THEME_SCHEMA from "../schemas/theme-book.theme.result.schema.json" with { type: "json" };
import AUDIT_SCHEMA from "../schemas/theme-book.audit.report.schema.json" with { type: "json" };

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
};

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

async function interpret(command: string, args: string[]): Promise<Interpretation> {
  const schema = COMMAND_SCHEMAS[command];
  if (!schema) fail(`unknown command "${command}"`);
  const { positionals, flags, booleans } = parseFlags(args, schema);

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
    const surface = getOne(flags, "surface");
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
    const hex = booleans.has("hex"), native = booleans.has("native"), audit = booleans.has("audit");
    const out = getOne(flags, "out");
    let built: ReturnType<typeof buildThemeBook>;
    try {
      built = buildThemeBook({ seeds, preset, mood, generator, standard: standard as AuditStandard | undefined, hexOutput: hex, nativeOutput: native, extension });
    } catch (e) {
      if (e instanceof ExtensionError) fail(e.message);
      throw e;
    }
    return {
      resolved: { seeds, preset, mood, generator, standard: standard ?? null, format, hex, native, audit, out: out ?? null, book: bookPath ?? null, bookSha256: bookSha256 ?? null },
      inputs: bookPath === undefined ? [] : [{ path: bookPath, role: "book" }],
      run: (run) => {
        const rendered = renderThemeOutput(built, format, { hex, native });
        const record: Record<string, unknown> = { event: "result", format, preset, mood };
        if (out) {
          writeFileSync(out, rendered, "utf8");
          record.path = out;
        } else {
          record.text = rendered;
        }
        if (audit) record.audit = plain(built.audit);
        run.result(record, RESULT("theme-book.theme.result"));
        if (audit && built.audit.exitCode !== 0) run.end(built.audit.exitCode);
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
  },
  retention: { count: 50 },
  human: (line) => {
    if (line.event !== "result") return null;
    const id = (line._schema as { id: string }).id;
    if (id === "theme-book.suggest.result") return formatSuggestText(line.suggestion as SuggestResult);
    if (id === "theme-book.audit.report") return formatAuditText(line.report as AuditReport);
    if (id === "theme-book.theme.result") {
      const head = typeof line.text === "string" ? line.text : `wrote ${String(line.format)} theme to ${String(line.path)}\n`;
      return line.audit ? head + "\n" + formatAuditText(line.audit as AuditReport) : head;
    }
    return null;
  },
});

async function cli(): Promise<number> {
  const argv = process.argv.slice(2);
  if (argv[0] === "eval") return runEval(argv.slice(1));
  const args = argv.length === 0 || argv[0] === "help" ? ["--help"] : argv;
  // `resolved` runs first, before the bootstrap line, so a usage error is a startup failure (exit 3);
  // `inputs` and the handler reuse that one interpretation.
  let current: { key: string; value: Interpretation } | undefined;
  const interpreted = async (rest: string[], command: string): Promise<Interpretation> => {
    const key = JSON.stringify([command, rest]);
    if (current?.key !== key) current = { key, value: await interpret(command, rest) };
    return current.value;
  };
  return parleyMain(tool, ["theme-book", ...args], async (run) => {
    if (!current) throw new Error("the handler ran before its arguments were interpreted");
    await current.value.run(run);
  }, {
    resolved: async (rest, command) => (await interpreted(rest, command)).resolved,
    inputs: async (rest, command) => (await interpreted(rest, command)).inputs,
  });
}

process.exit(await cli());
