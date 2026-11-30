/**
 * theme-book's roles: the jobs a colour does in a theme, in theme-book's own `tb.` namespace
 * (ADR 0001, Table 6). The file formats under `schemas/` list the same names; a test checks that
 * this list and theirs agree.
 */
export const ROLES = [
  "tb.page",
  "tb.page.ink",
  "tb.raised",
  "tb.raised.ink",
  "tb.overlay",
  "tb.overlay.ink",
  "tb.action",
  "tb.action.ink",
  "tb.action.quiet",
  "tb.action.quiet.ink",
  "tb.subtle",
  "tb.subtle.ink",
  "tb.highlight",
  "tb.highlight.ink",
  "tb.danger",
  "tb.danger.ink",
  "tb.edge",
  "tb.edge.field",
  "tb.focus",
  "tb.chart.1",
  "tb.chart.2",
  "tb.chart.3",
  "tb.chart.4",
  "tb.chart.5",
  "tb.side",
  "tb.side.ink",
  "tb.side.action",
  "tb.side.action.ink",
  "tb.side.highlight",
  "tb.side.highlight.ink",
  "tb.side.edge",
  "tb.side.focus",
] as const;

export type Role = (typeof ROLES)[number];

const ROLE_SET: ReadonlySet<string> = new Set(ROLES);

export function isRole(name: string): name is Role {
  return ROLE_SET.has(name);
}

/** The two modes, in the order every file lists them. */
export const MODES = ["light", "dark"] as const;
export type ModeName = (typeof MODES)[number];
