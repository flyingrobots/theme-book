/**
 * The role decision (ADR 0001): a token's role from its name alone, in a fixed order. The
 * dialects, in the order given, each by its exact `names` and then its `patterns`; then the
 * keyword ladder. The first that gives a role decides, so a token gets at most one role, and the
 * decision records what made it.
 */
import { isRole, type Role } from "../roles";
import { matchGlob, type Dialect } from "./dialect";

export type DecidedBy =
  | { readonly kind: "dialect"; readonly dialect: string; readonly rule: string }
  | { readonly kind: "keyword"; readonly keyword: string };

export interface RoleDecision {
  readonly role: Role;
  readonly decided_by: DecidedBy;
}

/** The role a dialect gives a token name, by its `names` and then its `patterns`, or null. */
export function dialectRole(name: string, dialect: Dialect): RoleDecision | null {
  if (Object.hasOwn(dialect.names, name)) {
    return { role: dialect.names[name]!, decided_by: { kind: "dialect", dialect: dialect.name, rule: name } };
  }
  for (const p of dialect.patterns) {
    const matched = matchGlob(p.glob, name);
    if (matched === null) continue;
    const role = p.role.replace("*", matched);
    if (isRole(role)) return { role, decided_by: { kind: "dialect", dialect: dialect.name, rule: p.glob } };
  }
  return null;
}

const INK_WORDS: ReadonlySet<string> = new Set(["text", "fg", "foreground", "ink"]);
const SURFACE_WORDS: ReadonlySet<string> = new Set(["bg", "background", "surface"]);

/** A token name's words: split at `-`, `_` and lowercase-to-uppercase changes, in lowercase. */
function words(name: string): string[] {
  return name
    .replace(/^--/, "")
    .split(/[-_]+|(?<=[a-z0-9])(?=[A-Z])/)
    .filter((w) => w.length > 0)
    .map((w) => w.toLowerCase());
}

const keyword = (role: Role, word: string): RoleDecision => ({ role, decided_by: { kind: "keyword", keyword: word } });

/**
 * The keyword ladder: a role from the words of a token's name (split at `-`, `_` and lowercase-to-
 * uppercase changes, compared in lowercase), or null when no rung matches. The rungs, first match
 * wins: `link` is `tb.action`; an ink word (`text`, `fg`, `foreground`, `ink`) with `accent` is
 * `tb.action.ink`; an ink word alone is `tb.page.ink`; `accent` is `tb.action`; a surface word
 * (`bg`, `background`, `surface`) is `tb.page`. The decision records the word that matched, or
 * the ink word and `accent` joined by `+`.
 */
export function keywordRole(name: string): RoleDecision | null {
  const ws = words(name);
  if (ws.includes("link")) return keyword("tb.action", "link");
  const ink = ws.find((w) => INK_WORDS.has(w));
  const accent = ws.includes("accent");
  if (ink !== undefined && accent) return keyword("tb.action.ink", `${ink}+accent`);
  if (ink !== undefined) return keyword("tb.page.ink", ink);
  if (accent) return keyword("tb.action", "accent");
  const surface = ws.find((w) => SURFACE_WORDS.has(w));
  if (surface !== undefined) return keyword("tb.page", surface);
  return null;
}

/** The role decision for one token: each dialect in order, then the keyword ladder. */
export function decideRole(name: string, dialects: readonly Dialect[]): RoleDecision | null {
  for (const d of dialects) {
    const decided = dialectRole(name, d);
    if (decided !== null) return decided;
  }
  return keywordRole(name);
}
