/**
 * `theme-book specimen` (flyingrobots/theme-book#7): the README's SVG UI specimen as a command, for a
 * theme built from seeds or for a token file the audit can read.
 */
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { compositeOverSrgb, evaluateAudit, type AuditReport, parseCssColorExact, parseTokensFromText, rgbToDisplayHex } from "../src/audit";
import { buildThemeBook } from "../src/books";
import { checkRecord, SCHEMAS } from "parley-vous/write";

// Every test spawns the CLI: a cold start is about a second, and several under load.
setDefaultTimeout(30_000);

const ROOT = resolve(import.meta.dir, "..");
const CLI = join(ROOT, "bin", "theme-book");
const FIX = join(ROOT, "test", "fixtures", "specimen");
const STOCK = join(ROOT, "test", "fixtures", "shadcn-stock-index.css");
const SEED = "#2563eb";

interface Line {
  event: string;
  _schema: { id: string; version: string };
  [key: string]: unknown;
}

/** Runs the CLI in `cwd`. */
function cliIn(cwd: string, args: string[]) {
  const r = Bun.spawnSync([CLI, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  return { status: r.exitCode, stdout: r.stdout.toString(), stderr: r.stderr.toString() };
}

/** Runs `body` in a fresh working directory, so receipts and files land outside the repository. */
function inTempDir<T>(body: (cwd: string) => T): T {
  const cwd = mkdtempSync(join(tmpdir(), "theme-book-specimen-"));
  try {
    return body(cwd);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function cli(args: string[]) {
  return inTempDir((cwd) => cliIn(cwd, args));
}

function schemaFor(id: string, version: string): unknown {
  if (id.startsWith("theme-book.")) {
    const schema = JSON.parse(readFileSync(join(ROOT, "schemas", `${id}.schema.json`), "utf8")) as { properties: { _schema: { properties: { version: { const: string } } } } };
    expect(schema.properties._schema.properties.version.const).toBe(version);
    return schema;
  }
  const found = SCHEMAS.find((s) => s.id === id && s.version === version);
  expect(found, `${id}@${version} is a schema the package ships`).toBeDefined();
  return found!.schema;
}

/** Every non-empty line of a stream, parsed and validated against the schema it declares. */
function lines(stream: string): Line[] {
  return stream
    .split("\n")
    .filter((l) => l.length > 0)
    .map((l) => {
      const v = JSON.parse(l) as Line;
      const result = checkRecord(v, schemaFor(v._schema.id, v._schema.version));
      expect(result.ok ? [] : result.errors, `${v._schema.id} line validates`).toEqual([]);
      return v;
    });
}

/** The one specimen result line of a run's stdout. */
function result(stdout: string): Line {
  const hits = lines(stdout).filter((l) => l._schema.id === "theme-book.specimen.result");
  expect(hits.length).toBe(1);
  return hits[0]!;
}

/** The SVG a successful run carries, from a fresh run. */
function freshSvg(args: string[]): string {
  const r = cli(args);
  expect([r.status, r.stderr]).toEqual([0, ""]);
  const text = result(r.stdout).text;
  expect(typeof text).toBe("string");
  return text as string;
}

// Each spawn costs a cold start of a second or more. The command is deterministic (tested below on
// two fresh runs), so tests that only read the SVG of the same arguments share one run.
const svgCache = new Map<string, string>();
function svgOf(args: string[]): string {
  const key = JSON.stringify(args);
  if (!svgCache.has(key)) svgCache.set(key, freshSvg(args));
  return svgCache.get(key)!;
}

/**
 * Well-formedness, as an XML parser would judge the subset the specimen writes: one root `<svg>` in
 * the SVG namespace, every element closed in order, and no bare `&` or `<` in text or attributes.
 */
function wellFormedSvgProblems(svg: string): string[] {
  const problems: string[] = [];
  const body = svg.replace(/<!--[\s\S]*?-->/g, "");
  if (!/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[\s>]/.test(body)) problems.push("does not start with <svg xmlns=...>");
  const stack: string[] = [];
  let roots = 0;
  for (const m of body.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|[^>"])*?)(\/?)>/g)) {
    const [, close, name, , selfClose] = m;
    if (close) {
      const open = stack.pop();
      if (open !== name) problems.push(`</${name}> closes <${open ?? "nothing"}>`);
    } else if (!selfClose) {
      if (stack.length === 0) roots++;
      stack.push(name!);
    } else if (stack.length === 0) roots++;
  }
  if (stack.length > 0) problems.push(`unclosed: ${stack.join(", ")}`);
  if (roots !== 1) problems.push(`${roots} root elements`);
  const outsideTags = body.replace(/<(?:"[^"]*"|[^>"])*>/g, "");
  if (/&(?!amp;|lt;|gt;|quot;|#\d+;)/.test(body)) problems.push("a bare &");
  if (/</.test(outsideTags)) problems.push("a bare <");
  return problems;
}

/** How many panels an SVG draws: each is one translated group. */
const panelCount = (svg: string) => (svg.match(/<g transform="translate\(/g) ?? []).length;

/**
 * The colours one panel paints on three elements: the page (the panel's own rect at 0,0), the
 * Publish button, and the five bars in order. Read off the elements themselves, because a theme
 * such as stock shadcn reuses one hex in several places (its light ink is its dark page).
 */
function paintedIn(svg: string, panel: number): { page: string; publish: string; bars: string[] } {
  const g = svg.split('<g transform="translate(')[panel + 1] ?? "";
  return {
    page: g.match(/<rect x="0" y="0" [^>]*fill="(#[0-9a-f]{6})"/)?.[1] ?? "none",
    publish: g.match(/fill="(#[0-9a-f]{6})"\/>\s*<text[^>]*>Publish</)?.[1] ?? "none",
    bars: [...g.matchAll(/<rect [^>]*rx="5" fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]!),
  };
}

/**
 * The audit pill a mode shows, by the CLI reference's rule: fail when one of the mode's required
 * pairs fails; incomplete when one is unverified, the mode has none, or a token was skipped in an
 * unsupported conditional rule placed in no mode or in this one; otherwise a tick.
 */
function pillFor(report: AuditReport, mode: "light" | "dark"): string {
  const required = report.pairs.filter((p) => p.mode === mode && p.required);
  if (required.some((p) => !p.pass)) return "Audit fail";
  const unmeasured =
    required.length === 0 ||
    report.coverage.unverifiedPairs.some((p) => p.mode === mode && p.required) ||
    report.coverage.skippedTokens.some((t) => t.reason === "unsupported-conditional-at-rule" && (t.mode === "unknown" || t.mode === mode));
  return unmeasured ? "Audit incomplete" : `✓ ${required.length}/${required.length} ${report.standard}`;
}

/** The text of every audit pill in an SVG, in drawing order. */
const pillsOf = (svg: string) => [...svg.matchAll(/text-anchor="middle" font-size="11" font-weight="600"[^>]*>([^<]*)</g)].map((m) => m[1]);

/** A token's colour in `file` as the audit reads it, written as the specimen draws it. */
function tokenHex(file: string, mode: "light" | "dark", token: string): string {
  const parsed = parseTokensFromText(readFileSync(file, "utf8"), file);
  const c = parseCssColorExact(parsed[mode][token]!);
  if (!c.ok) throw new Error(`${token} in ${file} does not parse: ${c.reason}`);
  return rgbToDisplayHex(c.rgb);
}

describe("specimen from seeds", () => {
  // Oracle: the engine's own build of the same arguments, which the specimen must draw unchanged.
  const theme = buildThemeBook({ seeds: [SEED], preset: "shadcn", mood: "editorial", generator: "oklch" });

  test("emits a well-formed SVG with a light panel and a dark panel", () => {
    const svg = svgOf(["specimen", "--seed", SEED, "--mood", "editorial"]);
    expect(wellFormedSvgProblems(svg)).toEqual([]);
    expect(panelCount(svg)).toBe(2);
  });

  test("draws every colour the built theme resolved, in both modes", () => {
    const svg = svgOf(["specimen", "--seed", SEED, "--mood", "editorial"]);
    const drawn = ["background", "foreground", "card", "primary", "primary-foreground", "secondary", "accent", "ring", "destructive", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5"];
    const missing = (["light", "dark"] as const).flatMap((mode) =>
      drawn.filter((token) => !svg.includes(`"${theme[mode][token]!.hex}"`)).map((token) => `${mode} ${token}=${theme[mode][token]!.hex}`),
    );
    expect(missing).toEqual([]);
  });

  test("shows each mode's audit status in its pill", () => {
    const svg = svgOf(["specimen", "--seed", SEED, "--mood", "editorial"]);
    expect(pillsOf(svg)).toEqual([pillFor(theme.audit, "light"), pillFor(theme.audit, "dark")]);
  });

  test("the result line names the source, the build and the audit status, and substitutes nothing", () => {
    const r = cli(["specimen", "--seed", SEED, "--mood", "editorial"]);
    const line = result(r.stdout);
    expect({ source: line.source, preset: line.preset, mood: line.mood, generator: line.generator, standard: line.standard, modes: line.modes, status: (line.audit as { status: string }).status, substitutions: line.substitutions }).toEqual({
      source: "seeds",
      preset: "shadcn",
      mood: "editorial",
      generator: "oklch",
      standard: "wcag-aa",
      modes: ["light", "dark"],
      status: theme.audit.status,
      substitutions: [],
    });
  });

  test("is byte-identical across runs", () => {
    const args = ["specimen", "--seed", SEED, "--mood", "editorial"];
    expect(freshSvg(args)).toBe(freshSvg(args));
  });

  test("matches the committed golden for --seed #2563eb --mood editorial", () => {
    // Change detection: the golden is whatever this command drew when it was reviewed (docs/topics/cli).
    expect(svgOf(["specimen", "--seed", SEED, "--mood", "editorial"])).toBe(readFileSync(join(FIX, "seed-2563eb-editorial.svg"), "utf8"));
  });

  test("the semantic preset draws its surface, ink and accent tokens", () => {
    const semantic = buildThemeBook({ seeds: [SEED], preset: "semantic", mood: "neutral", generator: "oklch" });
    const svg = svgOf(["specimen", "--seed", SEED, "--preset", "semantic"]);
    const missing = (["light", "dark"] as const).flatMap((mode) =>
      ["surface", "surface-raised", "ink", "ink-muted", "accent", "accent-ink", "focus", "danger"]
        .filter((token) => !svg.includes(`"${semantic[mode][token]!.hex}"`))
        .map((token) => `${mode} ${token}`),
    );
    expect(missing).toEqual([]);
  });
});

describe("specimen from a token file", () => {
  test("stock shadcn CSS: a well-formed SVG with both modes", () => {
    const svg = svgOf(["specimen", STOCK]);
    expect(wellFormedSvgProblems(svg)).toEqual([]);
    expect(panelCount(svg)).toBe(2);
  });

  test("stock shadcn CSS: each panel paints its own mode's page, primary and chart colours", () => {
    const svg = svgOf(["specimen", STOCK]);
    const painted = [paintedIn(svg, 0), paintedIn(svg, 1)];
    const expected = (["light", "dark"] as const).map((mode) => ({
      page: tokenHex(STOCK, mode, "background"),
      publish: tokenHex(STOCK, mode, "primary"),
      bars: [1, 2, 3, 4, 5].map((i) => tokenHex(STOCK, mode, `chart-${i}`)),
    }));
    expect(painted).toEqual(expected);
  });

  test("stock shadcn CSS: each pill shows the audit of the file at the default standard", () => {
    // Oracle: the audit command's own evaluation of the same file.
    const report = evaluateAudit(parseTokensFromText(readFileSync(STOCK, "utf8"), STOCK), { standard: "wcag-aa" });
    const svg = svgOf(["specimen", STOCK]);
    expect(pillsOf(svg)).toEqual([pillFor(report, "light"), pillFor(report, "dark")]);
  });

  test("--standard changes the standard the pill reports", () => {
    const r = cli(["specimen", STOCK, "--standard", "apca"]);
    expect(r.status).toBe(0);
    expect(result(r.stdout).standard).toBe("apca");
  });

  test("a light-only file draws one panel", () => {
    const svg = svgOf(["specimen", join(FIX, "light-only.css")]);
    expect(wellFormedSvgProblems(svg)).toEqual([]);
    expect(panelCount(svg)).toBe(1);
  });

  test("a file with no chart-* tokens draws each bar as an unfilled dashed frame and reports it", () => {
    const r = cli(["specimen", join(FIX, "light-only.css")]);
    const line = result(r.stdout);
    const svg = line.text as string;
    expect((svg.match(/stroke-dasharray/g) ?? []).length).toBeGreaterThanOrEqual(5);
    const charts = (line.substitutions as { mode: string; token: string; from: string | null; reason: string }[]).filter((s) => s.token.startsWith("chart-"));
    expect(charts).toEqual([1, 2, 3, 4, 5].map((i) => ({ mode: "light", token: `chart-${i}`, from: null, reason: "absent" })));
  });

  test("a file with semantic tokens draws its surface, ink and accent", () => {
    const file = join(FIX, "semantic.css");
    const svg = svgOf(["specimen", file]);
    const missing = (["light", "dark"] as const).flatMap((mode) =>
      ["surface", "surface-raised", "ink", "ink-muted", "accent", "accent-ink", "focus", "danger"].filter((t) => !svg.includes(`"${tokenHex(file, mode, t)}"`)).map((t) => `${mode} ${t}`),
    );
    expect(missing).toEqual([]);
  });

  test("a file with semantic tokens reports which token was drawn for each shadcn one", () => {
    const line = result(cli(["specimen", join(FIX, "semantic.css")]).stdout);
    const light = (line.substitutions as { mode: string; token: string; from: string | null; reason: string }[]).filter((s) => s.mode === "light");
    expect(light).toContainEqual({ mode: "light", token: "background", from: "surface", reason: "absent" });
    expect(light).toContainEqual({ mode: "light", token: "primary", from: "accent", reason: "absent" });
    expect(light).toContainEqual({ mode: "light", token: "ring", from: "focus", reason: "absent" });
  });
});

describe("specimen agrees with the audit behind its pills (Codex review on flyingrobots/theme-book#73)", () => {
  test("translucent ink is composited over the surface it is drawn on, not over the page", () => {
    const file = join(FIX, "translucent-ink.css");
    // Oracle: the audit's own compositing of primary-foreground over primary, the pair it measures.
    const parsed = parseTokensFromText(readFileSync(file, "utf8"), file);
    const ink = parseCssColorExact(parsed.light["primary-foreground"]!);
    const button = parseCssColorExact(parsed.light.primary!);
    if (!ink.ok || !button.ok) throw new Error("fixture colours do not parse");
    const expected = rgbToDisplayHex(compositeOverSrgb(ink.rgb, button.rgb));
    const svg = svgOf(["specimen", file]);
    const label = svg.match(/<text [^>]*fill="(#[0-9a-f]{6})"[^>]*>Publish</)?.[1];
    expect({ publishInk: label }).toEqual({ publishInk: expected });
  });

  test("a translucent button on a distinct card is drawn over the page, as the audit measures it (Baker Street F-1)", () => {
    const file = join(FIX, "translucent-surface.css");
    // Oracle: the audit's own measured pair, primary-foreground on primary after compositing.
    const report = evaluateAudit(parseTokensFromText(readFileSync(file, "utf8"), file));
    const pair = report.pairs.find((p) => p.mode === "light" && p.fgToken === "primary-foreground" && p.bgToken === "primary")!;
    const svg = svgOf(["specimen", file]);
    const button = svg.match(/<rect [^>]*fill="(#[0-9a-f]{6})"\/>\s*<text [^>]*fill="(#[0-9a-f]{6})"[^>]*>Publish</);
    expect({ fill: button?.[1], ink: button?.[2] }).toEqual({ fill: pair.bgHex, ink: pair.fgHex });
  });

  test("ink on a translucent card is composited in exact floats and rounded once, as the audit does (Baker Street F-6)", () => {
    const file = join(FIX, "double-translucent.css");
    // Oracle: the audit's own measured pair, card-foreground on card, which composites exact floats.
    const report = evaluateAudit(parseTokensFromText(readFileSync(file, "utf8"), file));
    const pair = report.pairs.find((p) => p.mode === "light" && p.fgToken === "card-foreground" && p.bgToken === "card")!;
    const svg = svgOf(["specimen", file]);
    const card = svg.match(/<rect [^>]*rx="10" fill="(#[0-9a-f]{6})"/)?.[1];
    const title = svg.match(/<text [^>]*fill="(#[0-9a-f]{6})"[^>]*>Release v0\.4\.0</)?.[1];
    expect({ card, title }).toEqual({ card: pair.bgHex, title: pair.fgHex });
  });

  test("a token skipped in an unsupported @media rule makes the pill incomplete, as the audit is", () => {
    const file = join(FIX, "conditional-incomplete.css");
    const r = cli(["specimen", file]);
    const line = result(r.stdout);
    expect((line.audit as { status: string }).status).toBe("incomplete");
    expect(pillsOf(line.text as string)).toEqual(["Audit incomplete"]);
  });
});

describe("substitutions say why a token was substituted (Baker Street F-9)", () => {
  test("a token present but unreadable is reported as unreadable, one the file lacks as absent", () => {
    const line = result(cli(["specimen", join(FIX, "unreadable.css")]).stdout);
    const subs = line.substitutions as { mode: string; token: string; from: string | null; reason: string }[];
    expect(subs.filter((s) => s.token === "primary" || s.token === "card")).toEqual([
      { mode: "light", token: "card", from: "background", reason: "absent" },
      { mode: "light", token: "primary", from: "foreground", reason: "unreadable" },
    ]);
  });
});

describe("specimen from a JSON token file", () => {
  test("each panel paints its own mode's page and primary", () => {
    const file = join(FIX, "tokens.json");
    const svg = svgOf(["specimen", file]);
    const painted = [paintedIn(svg, 0), paintedIn(svg, 1)].map(({ page, publish }) => ({ page, publish }));
    expect(painted).toEqual((["light", "dark"] as const).map((mode) => ({ page: tokenHex(file, mode, "background"), publish: tokenHex(file, mode, "primary") })));
  });

  test("a pair that fails only in an undrawn mode leaves the drawn pill to its own mode, and the result says fail", () => {
    // Baker Street F-4: the dark mode has a failing pair but no page, so it is not drawn.
    const r = cli(["specimen", join(FIX, "undrawn-dark.json")]);
    const line = result(r.stdout);
    expect({ status: (line.audit as { status: string }).status, modes: line.modes, pills: pillsOf(line.text as string) }).toEqual({
      status: "fail",
      modes: ["light"],
      pills: ["✓ 1/1 wcag-aa"],
    });
  });
});

describe("output", () => {
  test("--out writes the SVG and the result line names the path instead of the text", () => {
    inTempDir((cwd) => {
      const r = cliIn(cwd, ["specimen", "--seed", SEED, "--mood", "editorial", "--out", "preview.svg"]);
      expect(r.status).toBe(0);
      const line = result(r.stdout);
      expect(line.path).toBe("preview.svg");
      expect(line.text).toBeUndefined();
      expect(readFileSync(join(cwd, "preview.svg"), "utf8")).toBe(readFileSync(join(FIX, "seed-2563eb-editorial.svg"), "utf8"));
    });
  });

  test("an --out that cannot be written is a structured out.unwritable error, exit 2, with no result line", () => {
    inTempDir((cwd) => {
      const r = cliIn(cwd, ["specimen", "--seed", SEED, "--out", join("no-such-dir", "x.svg")]);
      expect(r.status).toBe(2);
      expect(lines(r.stdout).map((l) => l._schema.id)).toEqual(["parley-vous.run.bootstrap", "parley-vous.end"]);
      expect(lines(r.stderr).filter((l) => l._schema.id === "parley-vous.error").map((l) => l.code)).toEqual(["out.unwritable"]);
    });
  });

  test("--human prints the SVG alone on stdout", () => {
    const r = cli(["specimen", "--seed", SEED, "--mood", "editorial", "--human"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(readFileSync(join(FIX, "seed-2563eb-editorial.svg"), "utf8"));
  });

  test("--out --dry-run writes nothing and carries the SVG as text", () => {
    inTempDir((cwd) => {
      const r = cliIn(cwd, ["specimen", "--seed", SEED, "--out", "preview.svg", "--dry-run"]);
      expect(r.status).toBe(0);
      expect(existsSync(join(cwd, "preview.svg"))).toBe(false);
      expect(typeof result(r.stdout).text).toBe("string");
    });
  });

  test("specimen --help describes the specimen command, its effects and its result, and exits 0", () => {
    const r = cli(["specimen", "--help"]);
    expect(r.status).toBe(0);
    const commands = lines(r.stdout).filter((l) => l._schema.id === "parley-vous.command");
    expect(commands.map((l) => ({ name: l.name, writes: (l.effects as { writes: string[] }).writes, emits: (l.emits as { id: string }[]).map((e) => e.id).filter((id) => id.startsWith("theme-book.")) }))).toEqual([
      { name: "specimen", writes: ["<--out>"], emits: ["theme-book.specimen.result"] },
    ]);
  });

  test("--schema describes theme-book.specimen.result", () => {
    const r = cli(["--schema"]);
    const described = lines(r.stdout).filter((l) => l._schema.id === "parley-vous.schema").map((l) => l.id);
    expect(described).toContain("theme-book.specimen.result");
  });
});

describe("usage errors exit 3 before the bootstrap line", () => {
  // Oracle: the CLI reference, Table 6: a usage error is exit 3, one startup.failed line on stderr, nothing on stdout.
  // Every throw before the bootstrap line exits 3, so each case also checks that the message names its own fault.
  const cases: [string, string[], string][] = [
    ["an unknown option", ["specimen", "--seed", SEED, "--bogus"], 'unknown option "--bogus"'],
    ["no seed and no file", ["specimen"], "specimen requires --seed <color> or a <file.css|file.json> argument"],
    ["both a seed and a file", ["specimen", "--seed", SEED, STOCK], "not both"],
    ["a missing file", ["specimen", "no-such-file.css"], "file not found: no-such-file.css"],
    ["two files", ["specimen", STOCK, STOCK], "specimen takes one file, and was given 2"],
    ["--mood with a file", ["specimen", STOCK, "--mood", "vivid"], "--mood applies to --seed only"],
    ["an unreadable seed", ["specimen", "--seed", "notacolor"], 'Invalid CSS color: "notacolor"'],
    ["an unknown preset", ["specimen", "--seed", SEED, "--preset", "bogus"], 'invalid --preset "bogus"'],
    ["a file with no page colour", ["specimen", join(ROOT, "package.json")], "no mode with a background (or surface) and a foreground (or ink)"],
  ];
  for (const [name, args, fault] of cases) {
    test(`${name}`, () => {
      const r = cli(args);
      const err = lines(r.stderr);
      expect({ status: r.status, stdout: r.stdout, stderr: err.map((l) => l._schema.id) }).toEqual({
        status: 3,
        stdout: "",
        stderr: ["parley-vous.startup.failed"],
      });
      expect(String(err[0]!.problem)).toContain(fault);
    });
  }
});

describe("scripts/specimen.ts reuses src/specimen.ts", () => {
  test("the script defines none of the module's drawing functions itself", () => {
    const script = readFileSync(join(ROOT, "scripts", "specimen.ts"), "utf8");
    expect(script).toContain('from "../src/specimen"');
    const own = [...script.matchAll(/^(?:export )?function (\w+)/gm)].map((m) => m[1]);
    expect(own.filter((name) => ["esc", "textBox", "panelLayout", "panelText", "renderPanel"].includes(name!))).toEqual([]);
  });
});
