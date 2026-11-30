// Versioned preset rules, and extensions that name their parent and version (flyingrobots/theme-book#22).
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PRESET_RULES_VERSION, buildThemeBook, presetRulesFingerprint, presetRulesLines, type ThemePreset } from "../src/books";
import { ExtensionError, loadBookExtension } from "../src/extension";
import { renderThemeCss } from "../src/render";

const PRESETS: ThemePreset[] = ["shadcn", "semantic", "slide-deck"];
const recorded = JSON.parse(readFileSync(join(import.meta.dir, "fixtures", "preset-rules.json"), "utf8")) as Record<
  string,
  { version: string; fingerprint: string }
>;
// Extensions are written here, and the CLI runs here, so its receipts land outside the repository.
const dir = mkdtempSync(join(tmpdir(), "theme-book-ext-"));
const CLI = resolve(import.meta.dir, "..", "bin", "theme-book");

/** Write an extension module with no imports: the rule constructors arrive through `apply`. */
function extension(name: string, header: Record<string, unknown>, body: string): string {
  const path = join(dir, `${name}.ts`);
  writeFileSync(path, `export default { ...${JSON.stringify(header)}, apply({ light, dark, rules }) { ${body} } };\n`);
  return path;
}

const LIGHTER_DARK = 'dark.set("background", rules.closest(rules.color("oklch(0.145 0 0)"), rules.ref("neutrals")));';
const school = (version = PRESET_RULES_VERSION.shadcn, preset = "shadcn") =>
  extension(`school-${preset}-${version}`, { name: "school", version: "1.0.0", extends: { preset, version } }, LIGHTER_DARK);
const build = (opts: { seed?: string; extension?: Awaited<ReturnType<typeof loadBookExtension>> } = {}) =>
  buildThemeBook({ seeds: [opts.seed ?? "#0f766e"], preset: "shadcn", mood: "editorial", generator: "oklch", standard: "wcag-aaa", extension: opts.extension });

test.each(PRESETS)("the %s preset's rules are versioned, and a rule change without a version bump fails here", (preset) => {
  expect(PRESET_RULES_VERSION[preset]).toMatch(/^\d+\.\d+\.\d+$/);
  // If this fails you changed a rule: bump PRESET_RULES_VERSION and record the new fingerprint.
  expect({ version: PRESET_RULES_VERSION[preset], fingerprint: presetRulesFingerprint(preset) }).toEqual(recorded[preset]!);
}, 60_000); // a fingerprint builds a few hundred themes

test("a preset's fingerprint depends on its rules, not on the seeds", () => {
  // Other seeds of the same three kinds: the rules are the same, so the fingerprint must be too.
  const others = { chromatic: ["#2563eb"], achromatic: ["#555555"], "two-seed": ["#2563eb", "#eab308"] };
  expect(presetRulesFingerprint("shadcn", others)).toBe(presetRulesFingerprint("shadcn"));
}, 60_000);

test("the fingerprint covers the achromatic, second-seed, AAA and APCA rule branches", () => {
  const lines = presetRulesLines("shadcn");
  const configs = new Set(lines.map((l) => l.split(" ")[0]));
  // 7 moods (freak and corporate included) x 3 standards x 3 kinds of seed set.
  expect(configs.size).toBe(63);
  for (const part of ["/achromatic", "/two-seed", "/wcag-aaa/", "/apca/", "high-contrast/"]) {
    expect([part, [...configs].some((c) => c.includes(part))]).toEqual([part, true]);
  }
});

test("an extension overrides the rules it sets, and only the tokens that depend on them change", async () => {
  const base = build();
  const extended = build({ extension: await loadBookExtension(school()) });
  expect(extended.dark.background!.oklch).not.toBe(base.dark.background!.oklch);
  expect(extended.light).toEqual(base.light);
  // Tokens whose rules reach dark.background may move; every other dark token must not.
  const reaches = (key: string, seen = new Set<string>()): boolean => {
    if (key === "dark.background") return true;
    if (seen.has(key)) return false;
    seen.add(key);
    const name = key.replace(/^dark\./, "");
    return (extended.dark[name]?.dependencies ?? []).some((d) => reaches(d, seen));
  };
  const untouched = extended.darkKeys.filter((k) => !reaches(`dark.${k}`));
  expect(untouched.length).toBeGreaterThan(0); // zero witnesses would mean the check compared nothing
  for (const k of untouched) expect([k, extended.dark[k]!.oklch]).toEqual([k, base.dark[k]!.oklch]);
});

test("an extended theme is audited exactly like a preset", async () => {
  const extended = build({ extension: await loadBookExtension(school()) });
  expect(extended.audit.pairs.filter((p) => p.required).length).toBeGreaterThan(0);
  expect(extended.audit.status).toBe("pass");
});

test.each([
  ["a different parent version", () => school("0.0.1"), /extends shadcn@0\.0\.1, but this theme-book's shadcn rules are \d+\.\d+\.\d+/],
  ["a different parent preset", () => school(PRESET_RULES_VERSION.semantic, "semantic"), /extends semantic, but the theme is being built with --preset shadcn/],
  ["a token the preset does not emit", () => extension("custom-token", { name: "x", version: "1.0.0", extends: { preset: "shadcn", version: PRESET_RULES_VERSION.shadcn } }, 'dark.set("brand-glow", rules.color("#ff00ff"));'), /"brand-glow" is not a shadcn token/],
] as const)("an extension naming %s is refused", async (_, make, message) => {
  const ext = await loadBookExtension(make());
  expect(() => build({ extension: ext })).toThrow(message);
});

test.each([
  ["a version that is not semver", { name: "x", version: "one", extends: { preset: "shadcn", version: "1.0.0" } }, /version "one" must be semver/],
  ["a version with a leading zero", { name: "x", version: "01.0.0", extends: { preset: "shadcn", version: "1.0.0" } }, /version "01\.0\.0" must be semver/],
  ["a parent version that is not semver", { name: "x", version: "1.0.0", extends: { preset: "shadcn", version: "latest" } }, /extends\.version "latest" must be semver/],
  ["no parent", { name: "x", version: "1.0.0" }, /must name its parent: extends \{ preset, version \}/],
  ["no name", { version: "1.0.0", extends: { preset: "shadcn", version: "1.0.0" } }, /must have a name/],
] as const)("an extension with %s fails to load", async (_, header, message) => {
  await expect(loadBookExtension(extension(`bad-${Math.random().toString(36).slice(2)}`, header, ""))).rejects.toThrow(message);
});

test("an extension without apply fails to load", async () => {
  const path = join(dir, "no-apply.ts");
  writeFileSync(path, `export default { name: "x", version: "1.0.0", extends: { preset: "shadcn", version: "1.0.0" } };\n`);
  await expect(loadBookExtension(path)).rejects.toThrow(/must export an apply function/);
});

test("the recipe records the preset's rules version and the extension's name, version and hash", async () => {
  const path = school();
  const extended = build({ extension: await loadBookExtension(path) });
  const sha256 = new Bun.CryptoHasher("sha256").update(readFileSync(path)).digest("hex");
  expect(extended.recipe.book).toEqual({
    preset: "shadcn",
    rulesVersion: PRESET_RULES_VERSION.shadcn,
    extension: { name: "school", version: "1.0.0", sha256 },
  });
  expect(build().recipe.book).toEqual({ preset: "shadcn", rulesVersion: PRESET_RULES_VERSION.shadcn });
});

/** The problems of the Parley-vous lines a refused run wrote on stderr (flyingrobots/theme-book#36). */
const problem = (r: { stderr: Buffer }): string =>
  r.stderr.toString().split("\n").filter(Boolean).map((l) => String((JSON.parse(l) as { problem?: string }).problem ?? "")).join("\n");
/** The JSON theme a successful `theme --format json` run carried on its result line. */
const themeJson = (r: { stdout: Buffer }) => {
  const line = r.stdout.toString().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { _schema: { id: string }; text?: string })
    .find((l) => l._schema.id === "theme-book.theme.result");
  return JSON.parse(line!.text!);
};

test("the CLI builds with --book, and refuses a stale parent with exit 3", async () => {
  const ok = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--preset", "shadcn", "--mood", "editorial", "--standard", "wcag-aaa", "--format", "json", "--book", school()], { cwd: dir });
  expect(ok.exitCode).toBe(0);
  expect(themeJson(ok).recipe.book.extension.name).toBe("school");

  const stale = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--preset", "shadcn", "--book", school("0.0.1")], { cwd: dir });
  expect(stale.exitCode).toBe(3);
  expect(problem(stale)).toMatch(/extends shadcn@0\.0\.1, but this theme-book's shadcn rules are/);
}, 30_000); // spawns the CLI twice

test("the CLI refuses an empty --book and a leading-zero version with exit 3", () => {
  const empty = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--book="], { cwd: dir });
  expect([empty.exitCode, problem(empty)]).toEqual([3, expect.stringMatching(/--book requires a file path/)]);
  const zero = extension("leading-zero", { name: "x", version: "01.0.0", extends: { preset: "shadcn", version: PRESET_RULES_VERSION.shadcn } }, "");
  const bad = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--book", zero], { cwd: dir });
  expect([bad.exitCode, problem(bad)]).toEqual([3, expect.stringMatching(/version "01\.0\.0" must be semver/)]);
}, 30_000); // spawns the CLI

test("the recipe command replays the --book path literally in a POSIX shell", async () => {
  const loaded = await loadBookExtension(school());
  const awkward = "it's $HOME `x` \\ a b.ts"; // quote, expansion, substitution, backslash, spaces
  // Under the working directory, so the recipe records it as this relative word (flyingrobots/theme-book#27).
  const command = build({ extension: { ...loaded, path: resolve(awkward) } }).recipe.command;
  const arg = command.split(" --book ")[1]!;
  // Let sh parse the quoted word back, and compare it with the real path.
  expect(Bun.spawnSync(["sh", "-c", `printf '%s' ${arg}`]).stdout.toString()).toBe(awkward);
});

test("a --book path containing */ cannot close the CSS recipe comment, and still replays", async () => {
  const loaded = await loadBookExtension(school());
  const awkward = "a*/b */ x*/*.ts";
  const theme = build({ extension: { ...loaded, path: resolve(awkward) } });
  const line1 = renderThemeCss(theme, {}).split("\n")[0]!;
  // One comment: the only close is the last two characters.
  expect(line1.indexOf("*/")).toBe(line1.length - 2);
  // Both forms of the command replay to the real path in a POSIX shell.
  for (const command of [theme.recipe.command, line1.slice(3, -3)]) {
    const arg = command.split(" --book ")[1]!;
    expect(Bun.spawnSync(["sh", "-c", `printf '%s' ${arg}`]).stdout.toString()).toBe(awkward);
  }
}, 30_000); // builds a theme

test("ordinary arguments render the recipe line byte for byte as before", async () => {
  const loaded = await loadBookExtension(school());
  const theme = build({ extension: { ...loaded, path: resolve("ordinary dir/it's.ts") } });
  const sha = loaded.sha256;
  const expected = `theme-book theme --seed "#0f766e" --preset shadcn --mood editorial --generator oklch --standard wcag-aaa --book-sha256 ${sha} --book 'ordinary dir/it'\\''s.ts'`;
  expect(theme.recipe.command).toBe(expected);
  expect(renderThemeCss(theme, {}).split("\n")[0]).toBe(`/* ${expected} */`);
}, 30_000); // builds a theme

test("an extension loads from a path with a backslash, quote, spaces, # and ?", async () => {
  const path = join(dir, "it's \\ a b #h ?q.ts");
  const bytes = readFileSync(school());
  writeFileSync(path, bytes);
  const loaded = await loadBookExtension(path);
  expect(loaded.path).toBe(path);
  expect(loaded.sha256).toBe(new Bun.CryptoHasher("sha256").update(bytes).digest("hex"));
});

test("reloading a rewritten extension applies the new rules, and the hash describes them", async () => {
  const header = { name: "rewritten", version: "1.0.0", extends: { preset: "shadcn", version: PRESET_RULES_VERSION.shadcn } };
  const path = extension("rewritten", header, LIGHTER_DARK);
  const first = await loadBookExtension(path);
  extension("rewritten", { ...header, version: "2.0.0" }, LIGHTER_DARK.replace("0.145", "0.3"));
  const second = await loadBookExtension(path);
  const bytes = readFileSync(path);
  expect(second.version).toBe("2.0.0");
  expect(second.sha256).toBe(new Bun.CryptoHasher("sha256").update(bytes).digest("hex"));
  expect(second.sha256).not.toBe(first.sha256);
  expect(build({ extension: second }).dark.background).not.toBe(build({ extension: first }).dark.background);
});

// flyingrobots/theme-book#24: the hash names the extension module, which may import nothing.
const HEADER = `name: "x", version: "1.0.0", extends: { preset: "shadcn", version: "${PRESET_RULES_VERSION.shadcn}" }`;
const module = (name: string, source: string) => {
  const path = join(dir, `${name}.ts`);
  writeFileSync(path, source);
  return path;
};
const helper = module("helper", `export const L = "oklch(0.5 0.3 30)";\n`);

test.each([
  ["a relative static import", `import { L } from "./helper.ts";`, /imports "\.\/helper\.ts"/],
  ["an absolute static import", `import { L } from ${JSON.stringify(helper)};`, /imports ".*\/helper\.ts"/],
  ["a bare import of design-book", `import "design-book";`, /imports "design-book"/],
  ["a node: import", `import { readFileSync } from "node:fs";`, /imports "node:fs"/],
  ["a re-export", `export * from ${JSON.stringify(helper)};`, /imports ".*\/helper\.ts"/],
  ["a literal dynamic import", `const m = await import(${JSON.stringify(helper)});`, /imports ".*\/helper\.ts"/],
  ["a computed dynamic import", `const p = ${JSON.stringify(helper)}; const m = await import(p);`, /uses import\(\)/],
  ["a literal require", `const fs = require("node:fs");`, /imports "node:fs"/],
  ["a computed require", `const n = "node:fs"; const fs = require(n);`, /uses require/],
  ["import.meta.require", `const fs = import.meta.require("node:fs");`, /uses import\.meta/],
] as const)("an extension with %s is refused before it runs", async (name, line, message) => {
  const marker = join(dir, `ran-${name.replace(/\W+/g, "-")}`);
  const path = module(`import-${name.replace(/\W+/g, "-")}`, `${line}\nawait Bun.write(${JSON.stringify(marker)}, "ran");\nexport default { ${HEADER}, apply() {} };\n`);
  const err = await loadBookExtension(path).then(() => undefined, (e: unknown) => e);
  expect(err).toBeInstanceOf(ExtensionError);
  expect((err as Error).message).toMatch(/must import nothing/);
  expect((err as Error).message).toMatch(message);
  expect(existsSync(marker)).toBe(false); // refused from the bytes, before any of its code ran
});

test("a type-only import is allowed, since it is erased and loads nothing", async () => {
  const path = module("type-only", `import type { BookExtension } from "./extension";\nexport default { ${HEADER}, apply() {} } as unknown as BookExtension;\n`);
  expect((await loadBookExtension(path)).name).toBe("x");
});

test("the CLI refuses an extension that imports, with exit 3", () => {
  const path = module("cli-import", `import "design-book";\nexport default { ${HEADER}, apply() {} };\n`);
  const r = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--book", path], { cwd: dir });
  expect([r.exitCode, problem(r)]).toEqual([3, expect.stringMatching(/must import nothing, but imports "design-book"/)]);
}, 30_000); // spawns the CLI

test("an async apply is refused, in the library and the CLI with exit 3", async () => {
  const path = module("async-apply", `export default { ${HEADER}, async apply({ dark, rules }) { await 0; dark.set("background", rules.color("#f00")); } };\n`);
  expect(() => build({ extension: undefined })).not.toThrow();
  const loaded = await loadBookExtension(path);
  expect(() => build({ extension: loaded })).toThrow(/x@1\.0\.0 .*apply must return nothing; it returned a promise/);
  const r = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--book", path], { cwd: dir });
  expect([r.exitCode, problem(r)]).toEqual([3, expect.stringMatching(/apply must return nothing; it returned a promise/)]);
}, 30_000); // spawns the CLI

test("set() after apply returns throws", async () => {
  const path = module("late-set", `export default { ${HEADER}, apply(ctx) { globalThis.__lateCtx = ctx; } };\n`);
  build({ extension: await loadBookExtension(path) });
  const ctx = (globalThis as { __lateCtx?: { dark: { set(t: string, r: unknown): void }; rules: { color(c: string): unknown } } }).__lateCtx!;
  expect(() => ctx.dark.set("background", ctx.rules.color("#f00"))).toThrow(/extension x@1\.0\.0 \(.*\): set\(\) after apply returned/);
  expect(() => ctx.dark.set("background", ctx.rules.color("#f00"))).toThrow(ExtensionError);
});

test.each([
  ["an apply that throws", `apply() { throw new Error("boom"); }`, /apply threw: boom/],
  ["a rule naming a missing token", `apply({ dark, rules }) { dark.set("background", rules.ref("light.nope")); }`, /rules failed to resolve: .*nope/],
  ["a rule that is not an expression", `apply({ dark }) { dark.set("background", "red"); }`, /rules failed to resolve/],
] as const)("%s exits 3 naming the extension and its path", async (name, apply, message) => {
  const path = module(`errors-${name.replace(/\W+/g, "-")}`, `export default { ${HEADER}, ${apply} };\n`);
  const loaded = await loadBookExtension(path);
  expect(() => build({ extension: loaded })).toThrow(ExtensionError);
  const r = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--book", path], { cwd: dir });
  const stderr = problem(r);
  expect([r.exitCode, stderr.includes(`extension x@1.0.0 (${path})`)]).toEqual([3, true]);
  expect(stderr).toMatch(message);
}, 30_000); // spawns the CLI

// The --book-sha256 behaviours, one test each, so none makes more than two CLI runs (theme-book#81).
const shaRun = (...args: string[]) => Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", ...args], { cwd: dir });
const shaOf = (path: string) => new Bun.CryptoHasher("sha256").update(readFileSync(path)).digest("hex");

test("--book-sha256 accepts the extension's hash, in either case", () => {
  const path = school();
  const sha = shaOf(path);
  expect(shaRun("--book", path, "--book-sha256", sha).exitCode).toBe(0);
  expect(shaRun("--book", path, "--book-sha256", sha.toUpperCase()).exitCode).toBe(0);
}, 30_000); // two CLI runs

test("--book-sha256 refuses any other hash with exit 3, naming both", () => {
  const path = school();
  const sha = shaOf(path);
  const wrong = shaRun("--book", path, "--book-sha256", "0".repeat(64));
  expect([wrong.exitCode, problem(wrong)]).toEqual([3, expect.stringMatching(new RegExp(`sha256 is ${sha}, but --book-sha256 is 0{64}`))]);
}, 30_000); // one CLI run

test("--book-sha256 refuses a wrong hash before running the extension's code", () => {
  const marker = join(dir, "sha-mismatch-ran");
  const side = module("sha-side-effect", `await Bun.write(${JSON.stringify(marker)}, "ran");\nexport default { ${HEADER}, apply() {} };\n`);
  expect(shaRun("--book", side, "--book-sha256", "0".repeat(64)).exitCode).toBe(3);
  expect(existsSync(marker)).toBe(false);
}, 30_000); // one CLI run

test("--book-sha256 must be 64 hex digits and requires --book, with exit 3", () => {
  const path = school();
  const malformed = shaRun("--book", path, "--book-sha256", "abc");
  expect([malformed.exitCode, problem(malformed)]).toEqual([3, expect.stringMatching(/--book-sha256 must be 64 hex digits/)]);
  const alone = shaRun("--book-sha256", shaOf(path));
  expect([alone.exitCode, problem(alone)]).toEqual([3, expect.stringMatching(/--book-sha256 requires --book/)]);
}, 30_000); // two CLI runs

test("the recipe command records --book-sha256, so replaying it refuses a rewritten extension", () => {
  const header = { name: "replayed", version: "1.0.0", extends: { preset: "shadcn", version: PRESET_RULES_VERSION.shadcn } };
  const path = extension("replayed", header, LIGHTER_DARK);
  const first = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--format", "json", "--book", path], { cwd: dir });
  const recipe = themeJson(first).recipe as { command: string; book: { extension: { sha256: string } } };
  expect(recipe.command).toContain(` --book-sha256 ${recipe.book.extension.sha256} --book `);
  const replay = () => Bun.spawnSync(["sh", "-c", recipe.command.replace(/^theme-book /, `${JSON.stringify(CLI)} `)], { cwd: dir });
  expect(replay().exitCode).toBe(0);
  extension("replayed", header, LIGHTER_DARK.replace("0.145", "0.3"));
  const stale = replay();
  expect([stale.exitCode, problem(stale)]).toEqual([3, expect.stringMatching(/but --book-sha256 is/)]);
}, 30_000); // three CLI runs

test("an apply whose return value throws when inspected exits 3 naming the extension and its path", async () => {
  // CodeRabbit on flyingrobots/theme-book#25: reading `then` on the returned value runs the extension's code too.
  const path = module("throwing-then", `export default { ${HEADER}, apply() { return { get then() { throw new Error("boom"); } }; } };\n`);
  const loaded = await loadBookExtension(path);
  expect(() => build({ extension: loaded })).toThrow(ExtensionError);
  expect(() => build({ extension: loaded })).toThrow(/apply returned a value that threw when inspected: boom/);
  const r = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--book", path], { cwd: dir });
  const stderr = problem(r);
  expect([r.exitCode, stderr.includes(`extension x@1.0.0 (${path})`)]).toEqual([3, true]);
  expect(stderr).toMatch(/apply returned a value that threw when inspected: boom/);
}, 30_000); // spawns the CLI

// flyingrobots/theme-book#27: the recipe locates --book relative to the working directory, as replay
// resolves it, so it replays from any checkout; the SHA-256 already pins the content.
const recipeOf = (r: { stdout: Buffer }) => themeJson(r).recipe as { command: string };
/** The --book word of a recipe command, as a POSIX shell parses it back. */
const bookWord = (command: string) =>
  Bun.spawnSync(["sh", "-c", `printf '%s' ${command.split(" --book ")[1]!}`]).stdout.toString();
/** The theme text a successful default-mode `theme` run carried on its result line. */
const themeText = (r: { stdout: Buffer }) =>
  r.stdout.toString().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { _schema: { id: string }; text?: string })
    .find((l) => l._schema.id === "theme-book.theme.result")?.text;

test("a recipe made in one checkout replays byte-identically from a copy at another path", () => {
  const root = mkdtempSync(join(tmpdir(), "theme-book-replay-"));
  const made = join(root, "made", "registry");
  mkdirSync(join(made, "themes", "school"), { recursive: true });
  const book = join(made, "themes", "school", "school.book.ts");
  writeFileSync(book, readFileSync(school()));
  // The School case (flyingrobots/school#109): --book given as an absolute path.
  const first = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--mood", "editorial", "--book", book], { cwd: made });
  const css = themeText(first)!;
  const command = css.split("\n")[0]!.replace(/^\/\* /, "").replace(/ \*\/$/, "");
  // Move the checkout, so nothing is left at the path the recipe was made at.
  const clone = join(root, "elsewhere", "clone");
  mkdirSync(join(root, "elsewhere"));
  renameSync(made, clone);
  const replay = Bun.spawnSync(["sh", "-c", command.replace(/^theme-book /, `${JSON.stringify(CLI)} `)], { cwd: clone });
  expect({ exit: replay.exitCode, stderr: replay.stderr.toString(), command }).toEqual({ exit: 0, stderr: "", command });
  expect(themeText(replay)).toBe(css); // oracle: the first run's own output, byte for byte
}, 30_000); // two CLI runs

test.each([
  ["an absolute path under it", "themes/school.book.ts", (abs: string) => abs, "themes/school.book.ts"],
  ["a relative path with . and ..", "themes/school.book.ts", () => "./themes/../themes/school.book.ts", "themes/school.book.ts"],
  ["an absolute path beside it", "../books/school.book.ts", (abs: string) => abs, "../books/school.book.ts"],
  ["a file whose name starts with -", "-school.book.ts", (abs: string) => abs, "./-school.book.ts"],
] as const)("the recipe records --book given as %s relative to the working directory", (_, file, given, recorded) => {
  const root = mkdtempSync(join(tmpdir(), "theme-book-relative-"));
  const cwd = join(root, "project");
  const abs = join(cwd, file);
  mkdirSync(cwd, { recursive: true });
  mkdirSync(join(abs, ".."), { recursive: true });
  writeFileSync(abs, readFileSync(school()));
  const r = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--format", "json", "--book", given(abs)], { cwd });
  expect(r.exitCode).toBe(0);
  // Oracle: the path from the working directory to the file, written by hand for each case.
  expect(bookWord(recipeOf(r).command)).toBe(recorded);
}, 30_000); // spawns the CLI

test("the recipe keeps a checkout-local symlink in the --book path", () => {
  // Codex on flyingrobots/theme-book#67: project/books links to a shared directory outside the
  // checkout; the path through the link moves with the checkout, the link's target does not.
  const root = mkdtempSync(join(tmpdir(), "theme-book-symlink-"));
  const cwd = join(root, "project");
  mkdirSync(join(root, "shared"));
  mkdirSync(cwd);
  writeFileSync(join(root, "shared", "school.book.ts"), readFileSync(school()));
  symlinkSync(join(root, "shared"), join(cwd, "books"));
  const r = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--format", "json", "--book", "books/school.book.ts"], { cwd });
  expect(r.exitCode).toBe(0);
  // Oracle: the path as the checkout names it, written by hand.
  expect(bookWord(recipeOf(r).command)).toBe("books/school.book.ts");
}, 30_000); // spawns the CLI

test("the recipe resolves an alias of the working directory, such as macOS's /var for /private/var", () => {
  const root = mkdtempSync(join(tmpdir(), "theme-book-alias-"));
  const cwd = join(root, "real", "project");
  mkdirSync(join(cwd, "themes"), { recursive: true });
  writeFileSync(join(cwd, "themes", "school.book.ts"), readFileSync(school()));
  symlinkSync(join(root, "real"), join(root, "alias"));
  // The book named through the alias; the run's working directory is the real one.
  const given = join(root, "alias", "project", "themes", "school.book.ts");
  const r = Bun.spawnSync([CLI, "theme", "--seed", "#0f766e", "--format", "json", "--book", given], { cwd });
  expect(r.exitCode).toBe(0);
  // Oracle: the path from the working directory to the file, written by hand.
  expect(bookWord(recipeOf(r).command)).toBe("themes/school.book.ts");
}, 30_000); // spawns the CLI

// flyingrobots/theme-book#28: the CSS comment names the book extension, as the JSON recipe does.
test("the CSS recipe comment names the book extension as name@version, with its SHA-256", async () => {
  const loaded = await loadBookExtension(school());
  const css = renderThemeCss(build({ extension: loaded }));
  const comments = css.split("\n").filter((l) => l.startsWith("/*"));
  const line = comments.find((l) => l.includes("school@1.0.0"));
  expect([comments, line]).toEqual([comments, expect.any(String)]);
  expect(line).toContain(loaded.sha256);
  expect(line).toContain("book extension");
  // A theme without a book extension has no such line.
  expect(renderThemeCss(build())).not.toContain("book extension");
}, 60_000); // builds two themes

// flyingrobots/theme-book#28 (review R1): a name is an identifier, and it is written into a CSS comment.
test.each([
  ["a comment terminator", "x */ body{display:none} /*"],
  ["a comment opener", "x /* y"],
  ["a line feed", "x\nbody{display:none}"],
  ["a carriage return", "x\rbody{display:none}"],
  ["a form feed", "x\fbody{display:none}"],
  ["a line separator", "x y"],
  ["a paragraph separator", "x y"],
])("a book extension whose name holds %s fails to load", async (_, name) => {
  const path = extension(`hostile-${Math.random().toString(36).slice(2)}`, { name, version: "1.0.0", extends: { preset: "shadcn", version: PRESET_RULES_VERSION.shadcn } }, "");
  await expect(loadBookExtension(path)).rejects.toThrow(/name .* must not contain/);
}, 60_000);

test("the CSS comment line for a book extension holds one comment, closed at its end", async () => {
  const css = renderThemeCss(build({ extension: await loadBookExtension(school()) }));
  const line = css.split("\n").find((l) => l.includes("book extension"))!;
  expect([line.startsWith("/* "), line.endsWith(" */"), line.slice(2, -2).includes("*/"), line.slice(2, -2).includes("/*")]).toEqual([true, true, false, false]);
}, 60_000);
