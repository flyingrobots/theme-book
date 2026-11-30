// Book extensions: a site's own rules on top of a preset (flyingrobots/theme-book#22).
// An extension names itself, its version, and the preset and preset rules version it extends.
// Its rules are design-book expressions, built with constructors passed to `apply`, so an
// extension needs no imports, and it may have none: the hash names the extension module, which
// may import nothing, and any import is refused before the module loads (flyingrobots/theme-book#24).
// An extension that reads files at runtime (Bun.file, Bun.spawn, fetch) cannot be refused this
// way, and is outside the contract. Loading the module runs its top-level code, so
// that code runs before the header is checked.
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  bestContrastWith,
  closest,
  color,
  colorMix,
  furthestFrom,
  leastVivid,
  minContrastWith,
  mostVivid,
  nth,
  ref,
  relativeTo,
  shade,
} from "design-book";

export class ExtensionError extends Error {}

/** The rule constructors an extension builds its rules with. */
export const RULES = {
  bestContrastWith,
  closest,
  color,
  colorMix,
  furthestFrom,
  leastVivid,
  minContrastWith,
  mostVivid,
  nth,
  ref,
  relativeTo,
  shade,
};

export interface ExtensionScope {
  set(token: string, rule: unknown): void;
}

export interface ExtensionContext {
  light: ExtensionScope;
  dark: ExtensionScope;
  rules: typeof RULES;
}

export interface BookExtension {
  name: string;
  version: string;
  extends: { preset: string; version: string };
  apply: (ctx: ExtensionContext) => void;
  sha256: string;
  path: string;
}

const TRANSPILER = new Bun.Transpiler({ loader: "ts" });
const UNSAFE_NAME = /\/\*|\*\/|[\n\r\f\u2028\u2029]/;

// Forms the scan cannot name a specifier for: import() or require of a computed value, import.meta.require.
// Matched in the transpiled code, so comments never match, but a string holding one of these words
// does: the check refuses conservatively.
const UNNAMED_IMPORTS: Array<[RegExp, string]> = [
  [/\bimport\s*\.\s*meta\b/, "import.meta"],
  [/\bimport\s*\(/, "import()"],
  [/\brequire\b/, "require"],
];

/** The first import in a module's source, or undefined. Type-only imports are erased and load nothing. */
function firstImport(source: string): string | undefined {
  const named = TRANSPILER.scanImports(source)[0];
  if (named) return `imports ${JSON.stringify(named.path)}`;
  const code = TRANSPILER.transformSync(source); // comments gone, types erased
  for (const [pattern, form] of UNNAMED_IMPORTS) if (pattern.test(code)) return `uses ${form}`;
  return undefined;
}

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/; // semver core: no leading zeroes
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * The `--book` path a recipe records: the book extension's path relative to `cwd`, the directory
 * a replay resolves `--book` against, so the recipe replays from any checkout at any path while
 * the book extension keeps its place relative to that directory; the SHA-256 pins the content
 * (flyingrobots/theme-book#27). Only an alias of the working directory or of a directory above
 * it is resolved (macOS's /var for /private/var): the path keeps every link below that, so a
 * checkout's own `books -> /shared` link is recorded as `books/…`, not as its target. A name
 * starting with `-` gains `./`, so a replay reads it as a path, not an option. Where no relative
 * path exists (another Windows drive), the absolute path is kept.
 */
export function recipeBookPath(path: string, cwd: string): string {
  const real = (p: string): string | undefined => {
    try {
      return realpathSync(p);
    } catch {
      return undefined;
    }
  };
  const within = (outer: string, inner: string) => {
    const r = relative(outer, inner);
    return r === "" || (r.split(sep)[0] !== ".." && !isAbsolute(r));
  };
  const realCwd = real(cwd) ?? resolve(cwd);
  // The deepest directory on the book's own path that is the working directory or holds it,
  // once resolved: everything below it is kept as written, links included.
  let anchor = resolve(path);
  let rest = "";
  for (;;) {
    const parent = dirname(anchor);
    rest = rest === "" ? basename(anchor) : join(basename(anchor), rest);
    anchor = parent;
    const realAnchor = real(anchor);
    if (realAnchor !== undefined && within(realAnchor, realCwd)) {
      anchor = realAnchor;
      break;
    }
    if (dirname(anchor) === anchor) break; // the root, unresolvable: compare as written
  }
  const rel = relative(realCwd, join(anchor, rest));
  if (rel === "" || isAbsolute(rel)) return path;
  return rel.startsWith("-") ? `./${rel}` : rel;
}

/** Load and check an extension module. Throws ExtensionError naming the first problem. */
export async function loadBookExtension(file: string, opts: { sha256?: string } = {}): Promise<BookExtension> {
  const path = resolve(file);
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    throw new ExtensionError(`extension not found: ${path}`);
  }
  const fail = (msg: string): never => {
    throw new ExtensionError(`extension ${path}: ${msg}`);
  };
  const sha256 = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  if (opts.sha256 !== undefined && opts.sha256.toLowerCase() !== sha256) {
    return fail(`sha256 is ${sha256}, but --book-sha256 is ${opts.sha256.toLowerCase()}`);
  }
  let found: string | undefined;
  try {
    found = firstImport(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (err) {
    return fail(`failed to parse: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (found) return fail(`must import nothing, but ${found}`);
  // Import a private copy of the hashed bytes, so the code applied is the code the hash names,
  // never a module an earlier load cached or a file rewritten after it was read.
  const copyDir = mkdtempSync(join(tmpdir(), "theme-book-book-"));
  let mod: { default?: unknown };
  try {
    const copy = join(copyDir, `${sha256}.ts`);
    writeFileSync(copy, bytes);
    mod = (await import(pathToFileURL(copy).href)) as { default?: unknown };
  } catch (err) {
    return fail(`failed to import: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    rmSync(copyDir, { recursive: true, force: true });
  }
  const def = mod.default;
  if (!isObj(def)) return fail("must have a default export");
  if (typeof def.name !== "string" || def.name === "") return fail("must have a name");
  // A name is an identifier, and theme-book writes it into a CSS comment: it may not close that comment, open another or end the line.
  if (UNSAFE_NAME.test(def.name)) return fail(`name ${JSON.stringify(def.name).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)} must not contain "/*", "*/" or a line break`);
  if (typeof def.version !== "string" || !SEMVER.test(def.version)) return fail(`version ${JSON.stringify(def.version)} must be semver (major.minor.patch)`);
  const parent = def.extends;
  if (!isObj(parent) || typeof parent.preset !== "string") return fail("must name its parent: extends { preset, version }");
  if (typeof parent.version !== "string" || !SEMVER.test(parent.version)) return fail(`extends.version ${JSON.stringify(parent.version)} must be semver (major.minor.patch)`);
  if (typeof def.apply !== "function") return fail("must export an apply function");
  return {
    name: def.name,
    version: def.version,
    extends: { preset: parent.preset, version: parent.version },
    apply: def.apply as BookExtension["apply"],
    sha256,
    path,
  };
}
