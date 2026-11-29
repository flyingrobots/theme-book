/**
 * Dialects (ADR 0001): reusable rules for turning one vocabulary's token names into roles. This
 * module checks a dialect file against `schemas/theme-book.dialect.schema.json` and the rules the
 * schema cannot state, and matches its name patterns. It reads no file itself: the caller hands it
 * the bytes, so `map` and later `import` load dialects the same way.
 */
import type { ModeName, Role } from "../roles";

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

/**
 * Reads a dialect from its file's bytes. `origin` names the file in any error. Throws
 * `DialectError` for a file that is not a valid dialect.
 */
export function readDialect(bytes: Uint8Array, origin: string): LoadedDialect {
  void bytes;
  void origin;
  throw new Error("not implemented");
}

/**
 * What a dialect glob's one `*` matched in a token name, or null when the glob does not match.
 * The `*` matches one run of ASCII letters, digits and underscores.
 */
export function matchGlob(glob: string, name: string): string | null {
  void glob;
  void name;
  throw new Error("not implemented");
}
