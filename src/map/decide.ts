/**
 * The role decision (ADR 0001): a token's role from its name alone, in a fixed order. The
 * dialects, in the order given, each by its exact `names` and then its `patterns`; then the
 * keyword ladder. The first that gives a role decides, so a token gets at most one role, and the
 * decision records what made it.
 */
import type { Role } from "../roles";
import type { Dialect } from "./dialect";

export type DecidedBy =
  | { readonly kind: "dialect"; readonly dialect: string; readonly rule: string }
  | { readonly kind: "keyword"; readonly keyword: string };

export interface RoleDecision {
  readonly role: Role;
  readonly decided_by: DecidedBy;
}

/** The role a dialect gives a token name, by its `names` and then its `patterns`, or null. */
export function dialectRole(name: string, dialect: Dialect): RoleDecision | null {
  void name;
  void dialect;
  throw new Error("not implemented");
}

/**
 * The keyword ladder: a role from the words of a token's name (split at `-`, `_` and lowercase-to-
 * uppercase changes, compared in lowercase), or null when no rung matches. The rungs, first match
 * wins: `link` is `tb.action`; an ink word (`text`, `fg`, `foreground`, `ink`) with `accent` is
 * `tb.action.ink`; an ink word alone is `tb.page.ink`; `accent` is `tb.action`; a surface word
 * (`bg`, `background`, `surface`) is `tb.page`.
 */
export function keywordRole(name: string): RoleDecision | null {
  void name;
  throw new Error("not implemented");
}

/** The role decision for one token: each dialect in order, then the keyword ladder. */
export function decideRole(name: string, dialects: readonly Dialect[]): RoleDecision | null {
  void name;
  void dialects;
  throw new Error("not implemented");
}
