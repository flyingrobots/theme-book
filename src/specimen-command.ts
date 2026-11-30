/**
 * `theme-book specimen`: draws the SVG UI specimen for a theme built from seeds, or for a token
 * file the audit can read. `src/cli.ts` registers it; the interpretation and the run are here.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { evaluateAudit, parseTokensFromText, type AuditReport, type AuditStandard, type TokenMapWithMeta } from "./audit";
import { buildThemeBook, PRESET_RULES_VERSION, type ThemePreset } from "./books";
import { MOOD_PROFILES, parseToOklch, type GeneratorKind, type Mood } from "./palette";
import type { Run } from "./parley";
import { builtThemePanels, drawableModes, specimenSvg, tokenFilePanels, type Panel } from "./specimen";

/** A usage error: thrown before the bootstrap line, the writer reports it as a startup failure (exit 3). */
export class SpecimenUsageError extends Error {}

function fail(msg: string): never {
  throw new SpecimenUsageError(msg);
}

export const SPECIMEN_FLAGS = {
  valueFlags: new Set(["seed", "preset", "mood", "generator", "standard", "out"]),
  boolFlags: new Set<string>(),
};

export const SPECIMEN_RESULT = { id: "theme-book.specimen.result", version: "1.0.0" } as const;

export const SPECIMEN_COMMAND = {
  intent: "Draw a theme as an SVG UI specimen, light and dark panels side by side, from seed colours or from a CSS or JSON token file, inline or to --out",
  effects: { reads: ["<file>"], writes: ["<--out>"], network: false, idempotent: true },
};

const GENERATORS: readonly GeneratorKind[] = ["oklch", "poline", "rampensau"];
const STANDARDS: readonly AuditStandard[] = ["wcag-aa", "wcag-aaa", "apca"];

const isMood = (v: string): v is Mood => Object.hasOwn(MOOD_PROFILES, v);
const isPreset = (v: string): v is ThemePreset => Object.hasOwn(PRESET_RULES_VERSION, v);
const isGenerator = (v: string): v is GeneratorKind => GENERATORS.some((g) => g === v);
const isStandard = (v: string): v is AuditStandard => STANDARDS.some((s) => s === v);

const last = (flags: Record<string, string[]>, key: string): string | undefined => flags[key]?.at(-1);

/** What a specimen run draws: a theme to build, or a parsed file with its audit. */
type Source =
  | { kind: "seeds"; seeds: string[]; preset: ThemePreset; mood: Mood; generator: GeneratorKind; standard: AuditStandard | undefined }
  | { kind: "file"; file: string; parsed: TokenMapWithMeta; standard: AuditStandard };

export interface SpecimenInterpretation {
  resolved: Record<string, unknown>;
  inputs: { path: string; role: string }[];
  run: (run: Run) => void;
}

/** Checks a specimen command line before the bootstrap line. Every refusal is a usage error. */
export function interpretSpecimen(positionals: string[], flags: Record<string, string[]>): SpecimenInterpretation {
  const seeds = flags.seed ?? [];
  if (seeds.length === 0 && positionals.length === 0) fail("specimen requires --seed <color> or a <file.css|file.json> argument");
  if (seeds.length > 0 && positionals.length > 0) fail("specimen takes --seed <color> or a file, not both");
  if (positionals.length > 1) fail(`specimen takes one file, and was given ${positionals.length}`);
  const standardFlag = last(flags, "standard");
  if (standardFlag !== undefined && !isStandard(standardFlag)) fail(`invalid --standard "${standardFlag}"`);
  const out = last(flags, "out");

  let source: Source;
  if (seeds.length > 0) {
    const preset = last(flags, "preset") ?? "shadcn";
    if (!isPreset(preset)) fail(`invalid --preset "${preset}"`);
    const mood = last(flags, "mood") ?? "neutral";
    if (!isMood(mood)) fail(`invalid --mood "${mood}"`);
    if ((mood === "freak" || mood === "corporate") && preset !== "shadcn") fail(`--mood ${mood} has rules for --preset shadcn only, not "${preset}"`);
    const generator = last(flags, "generator") ?? "oklch";
    if (!isGenerator(generator)) fail(`invalid --generator "${generator}"`);
    for (const seed of seeds) {
      try {
        parseToOklch(seed);
      } catch (e) {
        fail(e instanceof Error ? e.message : String(e));
      }
    }
    source = { kind: "seeds", seeds, preset, mood, generator, standard: standardFlag };
  } else {
    const file = positionals[0]!;
    for (const k of ["preset", "mood", "generator"]) {
      if (flags[k] !== undefined) fail(`--${k} applies to --seed only; a file's tokens are drawn as they are`);
    }
    if (!existsSync(file)) fail(`file not found: ${file}`);
    let parsed: TokenMapWithMeta;
    try {
      parsed = parseTokensFromText(readFileSync(file, "utf8"), file);
    } catch (err) {
      fail(`failed to parse ${file}: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (drawableModes(parsed).length === 0) fail(`${file} has no mode with a background (or surface) and a foreground (or ink) colour to draw`);
    source = { kind: "file", file, parsed, standard: standardFlag ?? "wcag-aa" };
  }

  const resolved =
    source.kind === "seeds"
      ? { source: "seeds", seeds: source.seeds, preset: source.preset, mood: source.mood, generator: source.generator, standard: source.standard ?? null, out: out ?? null }
      : { source: "file", file: source.file, standard: source.standard, out: out ?? null };
  return {
    resolved,
    inputs: source.kind === "file" ? [{ path: source.file, role: "tokens" }] : [],
    run: (run) => runSpecimen(run, source, out),
  };
}

/** Builds or audits, draws, and writes the one result line (or an `out.unwritable` error). */
function runSpecimen(run: Run, source: Source, out: string | undefined): void {
  let panels: Panel[];
  let report: AuditReport;
  const record: Record<string, unknown> = { event: "result", source: source.kind };
  if (source.kind === "seeds") {
    const theme = buildThemeBook({ seeds: source.seeds, preset: source.preset, mood: source.mood, generator: source.generator, standard: source.standard });
    report = theme.audit;
    panels = builtThemePanels(theme, {
      name: `${source.preset} · ${source.mood}`,
      subtitle: `seeds ${source.seeds.join(", ")} · generator=${source.generator}`,
    });
    Object.assign(record, { preset: source.preset, mood: source.mood, generator: source.generator });
  } else {
    report = evaluateAudit(source.parsed, { standard: source.standard });
    panels = tokenFilePanels(source.parsed, report, basename(source.file));
    record.file = source.file;
  }
  const modes = panels.map((p) => p.polarity);
  const svg = specimenSvg([panels], `theme-book UI specimen: ${modes.join(" and ")} ${modes.length === 1 ? "mode" : "modes"}`);
  Object.assign(record, {
    standard: report.standard,
    modes,
    audit: { status: report.status, passed: report.passed, failed: report.failed },
    substitutions: panels.flatMap((p) => p.substitutions),
  });
  if (out && !run.dryRun) {
    try {
      writeFileSync(out, svg, "utf8");
    } catch (e) {
      run.error({
        code: "out.unwritable",
        problem: e instanceof Error ? e.message : String(e),
        remedy: "pass an --out path in a directory that exists and that you can write",
      });
      return;
    }
    record.path = out;
  } else {
    record.text = svg;
  }
  run.result(record, SPECIMEN_RESULT);
}

/** The `--human` rendering of a specimen result: the SVG itself, or a note naming the file written. */
export function humanSpecimen(line: Record<string, unknown>): string {
  return typeof line.text === "string" ? line.text : `theme-book: wrote specimen to ${String(line.path)}\n`;
}
