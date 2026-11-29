/**
 * Builds a stylesheet's token map (`schemas/theme-book.token-map.schema.json`): every custom
 * property that resolves to a colour in at least one mode, its colour and declaring block in each
 * mode, and the role the role decision gives it. Pure: the caller reads the files and hands over
 * their bytes, so the same bytes always give the same token map.
 */
import type { ModeName, Role } from "../roles";
import type { DecidedBy } from "./decide";
import type { LoadedDialect, ModeRule } from "./dialect";

export interface TokenMapToken {
  readonly name: string;
  readonly colors: Partial<Record<ModeName, string>>;
  readonly declarations: Partial<Record<ModeName, number>>;
  readonly roles: readonly { readonly role: Role; readonly decided_by: DecidedBy | { readonly kind: "edit" } }[];
}

export interface TokenMapExtraPair {
  readonly ink: string;
  readonly surface: string;
  readonly kind: "text" | "non-text";
  readonly declared_by?: string;
}

/** A `theme-book.token-map` 1.0.0 document. */
export interface TokenMap {
  readonly _schema: { readonly id: "theme-book.token-map"; readonly version: "1.0.0" };
  readonly stylesheet: { readonly path?: string; readonly sha256: string };
  readonly dialects: readonly { readonly name: string; readonly sha256: string }[];
  readonly modes: readonly ModeName[];
  readonly mode_rules: readonly ModeRule[];
  readonly tokens: readonly TokenMapToken[];
  readonly extra_pairs: readonly TokenMapExtraPair[];
}

/** Why a token's value is not a colour in one mode. */
export type UnresolvedReason = "cyclic-var" | "unresolved-var" | "not-a-colour";

/** What `map` could not map. Each is a warning: the token map is still written. */
export type MapWarning =
  | { readonly code: "token.unmapped"; readonly token: string; readonly unlistable: boolean }
  | { readonly code: "role.unfilled"; readonly role: Role }
  | {
      readonly code: "token.unresolved";
      readonly token: string;
      readonly failures: readonly { readonly mode: ModeName; readonly reason: UnresolvedReason; readonly via?: string }[];
    };

/** Why no token map can be made from the stylesheet. */
export type MapRefusal =
  | { readonly code: "input.not_css"; readonly reason: string }
  | { readonly code: "input.no_tokens"; readonly declared: number };

export type MapOutcome =
  | { readonly ok: true; readonly tokenMap: TokenMap; readonly warnings: readonly MapWarning[] }
  | { readonly ok: false; readonly refusal: MapRefusal };

export interface MapInput {
  /** The stylesheet's exact bytes. */
  readonly bytes: Uint8Array;
  /** The path `map` was given, recorded for people. */
  readonly path?: string;
  /** The dialects named with `--dialect`, in order. */
  readonly named: readonly LoadedDialect[];
  /** The shipped dialects, tried by their `detect` only when none is named. */
  readonly shipped: readonly LoadedDialect[];
}

export function buildTokenMap(input: MapInput): MapOutcome {
  void input;
  throw new Error("not implemented");
}

/** A token map as `map` writes it: two-space JSON with a final newline. */
export function serializeTokenMap(map: TokenMap): string {
  void map;
  throw new Error("not implemented");
}
