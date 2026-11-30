/**
 * Builds a stylesheet's token map (`schemas/theme-book.token-map.schema.json`): every custom
 * property that resolves to a colour in at least one mode, its colour and declaring block in each
 * mode, and the role the role decision gives it. Pure: the caller reads the files and hands over
 * their bytes, so the same bytes always give the same token map.
 */
import { parseCssColorExact } from "../audit";
import { MODES, ROLES, type ModeName, type Role } from "../roles";
import { decideRole, type DecidedBy } from "./decide";
import { matchGlob, sha256Hex, TOKEN_NAME, type Dialect, type LoadedDialect, type ModeRule } from "./dialect";
import { DEFAULT_MODE_RULES, matchModeRule, modeEnvironments, type ModeEnvironments } from "./modes";
import { resolveValue } from "./resolve";
import { decodeStylesheet, parseStylesheet, StylesheetSyntaxError, type Stylesheet } from "./stylesheet";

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
  | {
      readonly code: "block.unmapped";
      /** The block's selector list, as written with its whitespace collapsed. */
      readonly selector: string;
      readonly media: string | null;
      /** Its custom properties whose values are colours. */
      readonly tokens: readonly string[];
    }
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
  | {
      readonly code: "input.no_tokens";
      readonly declared: number;
      /** Colour tokens the token map cannot list, by name; present only when there are some. */
      readonly unlistable?: readonly string[];
    };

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

/**
 * Whether a resolved value is a colour: one the audit's colour parser reads. A colour outside the
 * sRGB gamut is still a colour (the audit reports it), so only an unreadable value is refused.
 */
export function isColour(value: string): boolean {
  const parsed = parseCssColorExact(value);
  return parsed.ok || parsed.reason !== "unparseable-color";
}

/** The shipped dialect to use when none is named: the first whose `detect` tokens are all declared. */
export function detectDialect(sheet: Stylesheet, shipped: readonly LoadedDialect[]): LoadedDialect | undefined {
  const declared = new Set(sheet.blocks.flatMap((b) => b.declarations.map((d) => d.name)));
  return shipped.find((s) => (s.dialect.detect ?? []).length > 0 && s.dialect.detect!.every((n) => declared.has(n)));
}

/** The mode rules `map` applies: the first dialect's that has them, or theme-book's defaults. */
export function modeRulesFor(dialects: readonly Dialect[]): readonly ModeRule[] {
  return dialects.find((d) => d.modes !== undefined)?.modes ?? DEFAULT_MODE_RULES;
}

/** A mode rule with its fields in the order the format lists them. */
const ruleRecord = (r: ModeRule): ModeRule => ({ selector: r.selector, ...(r.media === undefined ? {} : { media: r.media }), applies_in: [...r.applies_in] });

interface Found {
  readonly name: string;
  readonly colors: Partial<Record<ModeName, string>>;
  readonly declarations: Partial<Record<ModeName, number>>;
  readonly failures: { mode: ModeName; reason: UnresolvedReason; via?: string }[];
}

/**
 * Each block that declares colour tokens but matches no mode rule: its tokens are not read, so
 * it is reported rather than dropped. A value counts as a colour when it resolves to one against
 * either mode's properties.
 */
function unmappedBlocks(sheet: Stylesheet, rules: readonly ModeRule[], env: ModeEnvironments): MapWarning[] {
  const found: { order: number; warning: MapWarning }[] = [];
  for (const block of sheet.blocks) {
    if (matchModeRule(block, rules) !== null) continue;
    const colourTokens = block.declarations
      .filter((d) => MODES.some((m) => {
        const r = resolveValue(d.value, (n) => env[m].get(n)?.value);
        return r.ok && isColour(r.value);
      }))
      .map((d) => d.name);
    if (colourTokens.length === 0) continue;
    found.push({
      order: block.declarations[0]!.order,
      warning: { code: "block.unmapped", selector: block.selectors.join(", "), media: block.media, tokens: [...new Set(colourTokens)] },
    });
  }
  // Blocks close inside out; report them in stylesheet order, by their first declaration.
  return found.sort((x, y) => x.order - y.order).map((f) => f.warning);
}

export function buildTokenMap(input: MapInput): MapOutcome {
  let sheet: Stylesheet;
  try {
    sheet = parseStylesheet(decodeStylesheet(input.bytes));
  } catch (e) {
    if (e instanceof StylesheetSyntaxError) return { ok: false, refusal: { code: "input.not_css", reason: e.message } };
    throw e;
  }

  const detected = input.named.length === 0 ? detectDialect(sheet, input.shipped) : undefined;
  const applied = input.named.length > 0 ? input.named : detected === undefined ? [] : [detected];
  const dialects = applied.map((a) => a.dialect);
  const rules = modeRulesFor(dialects);
  const env = modeEnvironments(sheet, rules);

  // Every custom property a mode holds, in the order of its first declaration.
  const first = new Map<string, number>();
  for (const mode of MODES) for (const [name, d] of env[mode]) first.set(name, Math.min(first.get(name) ?? Infinity, d.order));
  const names = [...first.keys()].sort((a, b) => first.get(a)! - first.get(b)!);

  const found: Found[] = names.map((name) => {
    const colors: Partial<Record<ModeName, string>> = {};
    const declarations: Partial<Record<ModeName, number>> = {};
    const failures: Found["failures"] = [];
    for (const mode of MODES) {
      const own = env[mode].get(name);
      if (own === undefined) continue;
      const r = resolveValue(own.value, (n) => env[mode].get(n)?.value, name);
      if (r.ok && isColour(r.value)) {
        colors[mode] = r.value;
        declarations[mode] = own.rule;
      } else {
        failures.push(r.ok ? { mode, reason: "not-a-colour" } : { mode, reason: r.reason, via: r.via });
      }
    }
    return { name, colors, declarations, failures };
  });

  const coloured = found.filter((f) => Object.keys(f.colors).length > 0);
  if (coloured.length === 0) return { ok: false, refusal: { code: "input.no_tokens", declared: names.length } };
  const listed = coloured.filter((f) => TOKEN_NAME.test(f.name));
  if (listed.length === 0) {
    return { ok: false, refusal: { code: "input.no_tokens", declared: names.length, unlistable: coloured.map((f) => f.name) } };
  }
  const listedNames = new Set(listed.map((f) => f.name));

  const extra_pairs: TokenMapExtraPair[] = [];
  const seen = new Set<string>();
  for (const d of dialects) {
    for (const pair of d.extra_pairs) {
      if (!listedNames.has(pair.surface)) continue;
      const inks = pair.ink.includes("*") ? listed.map((f) => f.name).filter((n) => matchGlob(pair.ink, n) !== null) : listedNames.has(pair.ink) ? [pair.ink] : [];
      for (const ink of inks) {
        const key = JSON.stringify([ink, pair.surface, pair.kind]);
        if (seen.has(key)) continue;
        seen.add(key);
        extra_pairs.push({ ink, surface: pair.surface, kind: pair.kind, declared_by: d.name });
      }
    }
  }
  const inPairs = new Set(extra_pairs.flatMap((p) => [p.ink, p.surface]));

  const tokens: TokenMapToken[] = [];
  const warnings: MapWarning[] = [...unmappedBlocks(sheet, rules, env)];
  const filled = new Set<Role>();
  for (const f of found) {
    if (f.failures.length > 0) warnings.push({ code: "token.unresolved", token: f.name, failures: f.failures });
    if (Object.keys(f.colors).length === 0) continue;
    if (!listedNames.has(f.name)) {
      warnings.push({ code: "token.unmapped", token: f.name, unlistable: true });
      continue;
    }
    const decision = decideRole(f.name, dialects);
    if (decision !== null) filled.add(decision.role);
    else if (!inPairs.has(f.name)) warnings.push({ code: "token.unmapped", token: f.name, unlistable: false });
    tokens.push({ name: f.name, colors: f.colors, declarations: f.declarations, roles: decision === null ? [] : [{ role: decision.role, decided_by: decision.decided_by }] });
  }
  for (const role of ROLES) if (!filled.has(role)) warnings.push({ code: "role.unfilled", role });

  const tokenMap: TokenMap = {
    _schema: { id: "theme-book.token-map", version: "1.0.0" },
    stylesheet: { ...(input.path === undefined ? {} : { path: input.path }), sha256: sha256Hex(input.bytes) },
    dialects: applied.map((a) => ({ name: a.dialect.name, sha256: a.sha256 })),
    modes: MODES.filter((m) => tokens.some((t) => t.colors[m] !== undefined)),
    mode_rules: rules.map(ruleRecord),
    tokens,
    extra_pairs,
  };
  return { ok: true, tokenMap, warnings };
}

/** A token map as `map` writes it: two-space JSON with a final newline. */
export function serializeTokenMap(map: TokenMap): string {
  return JSON.stringify(map, null, 2) + "\n";
}
