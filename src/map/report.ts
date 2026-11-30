/**
 * What `map` says about a token map: each refusal and warning as a diagnostic (code, problem,
 * remedy, detail), the result line's warning lists, and the `--human` table. The CLI writes them;
 * this module only words them.
 */
import { MODES } from "../roles";
import type { MapRefusal, MapWarning, TokenMap } from "./token-map";

export interface MapDiagnostic {
  readonly code: string;
  readonly problem: string;
  readonly remedy?: string;
  readonly detail?: Record<string, unknown>;
}

export function refusalDiagnostic(refusal: MapRefusal, path: string): MapDiagnostic {
  switch (refusal.code) {
    case "input.not_css":
      return { code: refusal.code, problem: `${path} is not CSS: ${refusal.reason}`, remedy: "pass a CSS stylesheet" };
    case "input.no_tokens":
      return {
        code: refusal.code,
        problem: refusal.unlistable !== undefined
          ? `${path} has colour tokens only under names the token map cannot list (${refusal.unlistable.join(", ")}): it lists ASCII letters, digits, _ and - only`
          : refusal.declared === 0
          ? `${path} declares no custom property in a block the mode rules match`
          : `none of the ${refusal.declared} custom properties ${path} declares in a mode block resolves to a colour`,
        remedy: "pass a stylesheet whose theme is in custom properties, or a --dialect whose mode rules name its blocks",
        detail: { declared: refusal.declared, ...(refusal.unlistable === undefined ? {} : { unlistable: refusal.unlistable }) },
      };
    default: {
      const never: never = refusal;
      return never;
    }
  }
}

/** How a block is named in a warning: its selector list, after its media query when it has one. */
export function blockName(selector: string, media: string | null): string {
  return media === null ? selector : `@media ${media} ${selector}`;
}

export function warningDiagnostic(w: MapWarning): MapDiagnostic {
  switch (w.code) {
    case "block.unmapped":
      return {
        code: w.code,
        problem: `${blockName(w.selector, w.media)} declares colour tokens (${w.tokens.join(", ")}) in a block no mode rule matches, so they are not read`,
        remedy: "name a --dialect whose mode rules match the block, if it holds a mode",
        detail: { selector: w.selector, media: w.media, tokens: w.tokens },
      };
    case "token.unmapped":
      return w.unlistable
        ? { code: w.code, problem: `${w.token} has a colour, but its name is not ASCII letters, digits, _ and -, so the token map cannot list it`, detail: { token: w.token, unlistable: true } }
        : { code: w.code, problem: `${w.token} has a colour, but no dialect or keyword gives it a role`, remedy: "give it a role in the token map during approval, or name a --dialect that maps it", detail: { token: w.token } };
    case "role.unfilled":
      return { code: w.code, problem: `no token fills ${w.role}`, detail: { role: w.role } };
    case "token.unresolved": {
      const why = w.failures.map((f) => `${f.mode}: ${f.reason === "not-a-colour" ? "not a colour" : f.reason === "cyclic-var" ? `a var() cycle through ${f.via}` : `${f.via} is not declared`}`);
      return { code: w.code, problem: `${w.token} does not resolve to a colour (${why.join("; ")})`, detail: { token: w.token, failures: w.failures } };
    }
    default: {
      const never: never = w;
      return never;
    }
  }
}

/** The result line's `warnings`: each warning code with the tokens or roles it names, in order. */
export function warningLists(ws: readonly MapWarning[]): Record<"block.unmapped" | "token.unmapped" | "role.unfilled" | "token.unresolved", string[]> {
  return {
    "block.unmapped": ws.flatMap((w) => (w.code === "block.unmapped" ? [blockName(w.selector, w.media)] : [])),
    "token.unmapped": ws.flatMap((w) => (w.code === "token.unmapped" ? [w.token] : [])),
    "role.unfilled": ws.flatMap((w) => (w.code === "role.unfilled" ? [w.role] : [])),
    "token.unresolved": ws.flatMap((w) => (w.code === "token.unresolved" ? [w.token] : [])),
  };
}

/** `--human`'s rendering of a warning line: one `theme-book: warning:` line, or nothing for `role.unfilled`, which the table lists. */
export function formatMapWarning(code: string, problem: string): string | null {
  if (code === "block.unmapped" || code === "token.unmapped" || code === "token.unresolved") return `theme-book: warning: ${problem}\n`;
  if (code === "role.unfilled") return "";
  return null;
}

/** `--human`'s rendering of the result: a table of the tokens, then what is unmapped and unfilled. */
export function formatMapText(stylesheet: string, map: TokenMap | undefined, lists: Record<string, string[]>, path?: string): string {
  const out: string[] = [];
  if (map !== undefined) {
    out.push(`Token map of ${stylesheet}`);
    out.push(`Dialects: ${map.dialects.length === 0 ? "none (keyword ladder only)" : map.dialects.map((d) => d.name).join(", ")}`);
    out.push(`Modes: ${map.modes.join(", ")}`);
    out.push("");
    const extra = new Set(map.extra_pairs.flatMap((p) => [p.ink, p.surface]));
    const rows = map.tokens.map((t) => [
      t.name,
      ...MODES.filter((m) => map.modes.includes(m)).map((m) => t.colors[m] ?? "-"),
      t.roles.length === 0 ? (extra.has(t.name) ? "(extra token)" : "(no role)") : t.roles.map((r) => r.role).join(", "),
      t.roles.map((r) => (r.decided_by.kind === "dialect" ? `${r.decided_by.dialect}: ${r.decided_by.rule}` : r.decided_by.kind === "keyword" ? `keyword: ${r.decided_by.keyword}` : "edit")).join(", "),
    ]);
    const header = ["Token", ...map.modes, "Role", "Decided by"];
    const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
    const line = (cells: string[]) => cells.map((c, i) => (i === cells.length - 1 ? c : c.padEnd(widths[i]!))).join("  ").trimEnd();
    out.push(line(header));
    for (const r of rows) out.push(line(r));
    out.push("");
    const withRole = map.tokens.filter((t) => t.roles.length > 0).length;
    out.push(`${map.tokens.length} tokens: ${withRole} with a role, ${lists["token.unmapped"]!.length} unmapped, ${lists["token.unresolved"]!.length} not resolved to a colour.`);
  } else {
    out.push(`theme-book: wrote the token map of ${stylesheet} to ${path}`);
    out.push(`${lists["token.unmapped"]!.length} tokens unmapped, ${lists["token.unresolved"]!.length} not resolved to a colour.`);
  }
  const unfilled = lists["role.unfilled"]!;
  out.push(unfilled.length === 0 ? "Every role is filled." : `${unfilled.length} roles unfilled: ${unfilled.join(", ")}.`);
  return out.join("\n") + "\n";
}
