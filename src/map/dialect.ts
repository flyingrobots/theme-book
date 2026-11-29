/**
 * Dialects (ADR 0001): reusable rules for turning one vocabulary's token names into roles. This
 * module checks a dialect file against `schemas/theme-book.dialect.schema.json` and the rules the
 * schema cannot state, and matches its name patterns. It reads no file itself: the caller hands it
 * the bytes, so `map` and later `import` load dialects the same way.
 */
import { createHash } from "node:crypto";
import type { ModeName, Role } from "../roles";
import { checkRecord } from "../parley";
import DIALECT_SCHEMA from "../../schemas/theme-book.dialect.schema.json" with { type: "json" };

/** Which rule blocks apply in which modes (the `modes` of a dialect, the `mode_rules` of a token map). */
export interface ModeRule {
  readonly selector: string;
  readonly media?: string;
  readonly applies_in: readonly ModeName[];
}

export interface DialectPattern {
  readonly glob: string;
  readonly role: string;
}

export interface DialectExtraPair {
  readonly ink: string;
  readonly surface: string;
  readonly kind: "text" | "non-text";
}

/** A dialect file's content, checked. */
export interface Dialect {
  readonly name: string;
  readonly description?: string;
  readonly modes?: readonly ModeRule[];
  readonly detect?: readonly string[];
  readonly names: Readonly<Record<string, Role>>;
  readonly patterns: readonly DialectPattern[];
  readonly extra_pairs: readonly DialectExtraPair[];
}

/** A dialect with the SHA-256 of the exact bytes it was read from, which a token map records. */
export interface LoadedDialect {
  readonly dialect: Dialect;
  readonly sha256: string;
}

/** A dialect file that cannot be used: not JSON, not a dialect, or breaking a rule the schema cannot state. */
export class DialectError extends Error {
  override name = "DialectError";
}

/** A token name the formats can list: `--` and ASCII letters, digits, `_` and `-`. */
export const TOKEN_NAME = /^--[A-Za-z0-9_-]+$/;

/** The SHA-256 of some bytes, in lowercase hex. */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Reads a dialect from its file's bytes. `origin` names the file in any error. Throws
 * `DialectError` for a file that is not a valid dialect.
 */
export function readDialect(bytes: Uint8Array, origin: string): LoadedDialect {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (e) {
    throw new DialectError(`${origin} is not a JSON file: ${e instanceof Error ? e.message : String(e)}`);
  }
  const checked = checkRecord(value, DIALECT_SCHEMA);
  if (!checked.ok) throw new DialectError(`${origin} is not a theme-book.dialect 1.0.0: ${checked.errors.join("; ")}`);
  // The schema has checked every field's shape; what it cannot say is checked here.
  const raw = value as Omit<Dialect, "names" | "patterns" | "extra_pairs"> & Partial<Pick<Dialect, "names" | "patterns" | "extra_pairs">>;
  const names = raw.names ?? {};
  for (const key of Object.keys(names)) {
    if (!TOKEN_NAME.test(key)) throw new DialectError(`${origin}: names key ${JSON.stringify(key)} is not a custom property (--name)`);
  }
  const dialect: Dialect = {
    name: raw.name,
    ...(raw.description === undefined ? {} : { description: raw.description }),
    ...(raw.modes === undefined ? {} : { modes: raw.modes }),
    ...(raw.detect === undefined ? {} : { detect: raw.detect }),
    names,
    patterns: raw.patterns ?? [],
    extra_pairs: raw.extra_pairs ?? [],
  };
  return { dialect, sha256: sha256Hex(bytes) };
}

/**
 * What a dialect glob's one `*` matched in a token name, or null when the glob does not match.
 * The `*` matches one run of ASCII letters, digits and underscores.
 */
export function matchGlob(glob: string, name: string): string | null {
  const star = glob.indexOf("*");
  if (star === -1) return glob === name ? "" : null;
  const prefix = glob.slice(0, star);
  const suffix = glob.slice(star + 1);
  if (name.length <= prefix.length + suffix.length || !name.startsWith(prefix) || !name.endsWith(suffix)) return null;
  const middle = name.slice(prefix.length, name.length - suffix.length);
  return /^[A-Za-z0-9_]+$/.test(middle) ? middle : null;
}
