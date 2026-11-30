/**
 * The SVG UI specimen: a theme drawn as an ordinary shadcn interface (heading, body text, muted
 * text, card, input with focus ring, primary and secondary buttons, accent chip, destructive
 * action and a five-bar chart), one panel per mode. Deterministic and browser-free.
 *
 * Geometry lives in `panelLayout()`, one box per element, so a test can check that no two elements
 * overlap and every element stays inside its container. The README's figure (`scripts/specimen.ts`)
 * and `theme-book specimen` both draw through this module.
 */
import { formatHex, parse } from "culori";
import { normalizeCssColorInput, type AuditReport, type TokenMapWithMeta } from "./audit";
import type { BuiltTheme } from "./books";
import { toSafeHex } from "./palette";

export type Polarity = "light" | "dark";

function esc(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Cuts `s` to at most `max` characters, ending in an ellipsis when it was cut. */
function fit(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

/** One element of a panel. `parent` names the box it must sit inside; siblings must not overlap. */
export interface LayoutBox {
  id: string;
  parent: "panel" | "card" | "chart";
  kind: "rect" | "text";
  x: number;
  y: number;
  w: number;
  h: number;
  /** For text: the baseline, the string and the font, so the box can be estimated. */
  baseline?: number;
  text?: string;
  fontSize?: number;
  mono?: boolean;
}

/** The text a panel shows. Only the strings that change between panels. */
export interface PanelText {
  title: string;
  subtitle: string;
  audit: string;
  seed: string;
  tokens: string;
  chartTitle: string;
}

// A generous width estimate: average advance per character as a fraction of the font size.
// Sans-serif UI faces average about 0.55em; monospace is 0.6em. Bold adds a little.
function textBox(
  id: string,
  parent: LayoutBox["parent"],
  x: number,
  baseline: number,
  text: string,
  fontSize: number,
  opts: { mono?: boolean; bold?: boolean; anchor?: "start" | "middle" } = {},
): LayoutBox {
  const per = opts.mono ? 0.62 : opts.bold ? 0.6 : 0.56;
  const w = text.length * fontSize * per;
  const left = opts.anchor === "middle" ? x - w / 2 : x;
  // Ascent ~0.9em above the baseline, descent ~0.25em below it.
  return {
    id,
    parent,
    kind: "text",
    x: left,
    y: baseline - fontSize * 0.9,
    w,
    h: fontSize * 1.15,
    baseline,
    text,
    fontSize,
    mono: opts.mono,
  };
}

export const BAR_HEIGHTS = [40, 56, 30, 48, 24];
/** The chart's baseline, in panel coordinates. */
const AXIS_Y = 340;
/** Bars are centred: 5 × 72 wide with 30 between them. */
const BAR_W = 72;
const BAR_GAP = 30;

export const SPECIMEN_PANEL = { w: 564, h: 380 } as const;

/** One gutter everywhere: around the panels, between them, and between rows. */
const GUTTER = 24;

/**
 * The most characters each file-derived string may take before it is cut, by the layout's own
 * width estimate: the title stops short of the audit pill, the subtitle too, and the command fits
 * the input box.
 */
const MAX_TITLE = 40;
const MAX_SUBTITLE = 60;
const MAX_COMMAND = 33;

/** Every element of one panel, in panel coordinates. */
export function panelLayout(w: number, h: number, t: PanelText): LayoutBox[] {
  const card = { x: 24, y: 70, w: w - 48, h: 172 };
  const chart = { x: 24, y: 254, w: w - 48, h: h - 254 - 16 };
  const barsLeft = (w - (BAR_HEIGHTS.length * BAR_W + (BAR_HEIGHTS.length - 1) * BAR_GAP)) / 2;
  const boxes: LayoutBox[] = [
    { id: "card", parent: "panel", kind: "rect", ...card },
    { id: "chart", parent: "panel", kind: "rect", ...chart },
    textBox("title", "panel", 24, 34, t.title, 16, { bold: true }),
    textBox("subtitle", "panel", 24, 54, t.subtitle, 11.5),
    { id: "audit-pill", parent: "panel", kind: "rect", x: w - 134, y: 18, w: 110, h: 24 },
    textBox("card-title", "card", 40, 96, "Release v0.4.0", 13.5, { bold: true }),
    textBox("card-body", "card", 40, 114, "Three tokens changed since v0.3.0. Review them before publishing.", 11.5),
    { id: "input", parent: "card", kind: "rect", x: 40, y: 128, w: 236, h: 32 },
    { id: "accent", parent: "card", kind: "rect", x: 288, y: 128, w: 136, h: 32 },
    { id: "primary", parent: "card", kind: "rect", x: 40, y: 172, w: 116, h: 32 },
    { id: "secondary", parent: "card", kind: "rect", x: 166, y: 172, w: 108, h: 32 },
    { id: "destructive", parent: "card", kind: "rect", x: 288, y: 172, w: 236, h: 32 },
    textBox("tokens", "card", 40, 226, t.tokens, 10.5, { mono: true }),
    textBox("chart-title", "chart", 24, 272, t.chartTitle, 11.5, { bold: true }),
  ];
  BAR_HEIGHTS.forEach((bh, i) => {
    const bx = barsLeft + i * (BAR_W + BAR_GAP);
    boxes.push({ id: `bar-${i + 1}`, parent: "chart", kind: "rect", x: bx, y: AXIS_Y - bh, w: BAR_W, h: bh });
    boxes.push(textBox(`bar-label-${i + 1}`, "chart", bx + BAR_W / 2, AXIS_Y + 14, `chart-${i + 1}`, 10, { mono: true, anchor: "middle" }));
  });
  return boxes;
}

/** The shadcn tokens a panel draws with. Each is drawn from the first token in its list that the theme has. */
const DRAWN_FROM = {
  background: ["background", "surface"],
  foreground: ["foreground", "ink"],
  card: ["card", "surface-raised", "background", "surface"],
  "card-foreground": ["card-foreground", "foreground", "ink"],
  muted: ["muted", "surface-sunken", "secondary", "card", "surface-raised", "background", "surface"],
  "muted-foreground": ["muted-foreground", "ink-muted", "foreground", "ink"],
  border: ["border", "input", "border-strong", "muted-foreground", "ink-muted", "foreground", "ink"],
  ring: ["ring", "focus", "primary", "accent", "foreground", "ink"],
  primary: ["primary", "accent", "foreground", "ink"],
  "primary-foreground": ["primary-foreground", "accent-ink", "background", "surface"],
  secondary: ["secondary", "surface-sunken", "muted", "card", "surface-raised", "background", "surface"],
  "secondary-foreground": ["secondary-foreground", "foreground", "ink"],
  accent: ["accent", "accent-hover", "secondary", "muted", "surface-raised", "background", "surface"],
  "accent-foreground": ["accent-foreground", "accent-ink", "foreground", "ink"],
  // Drawn as an unfilled dashed frame when the theme has neither.
  destructive: ["destructive", "danger"],
  "chart-1": ["chart-1"],
  "chart-2": ["chart-2"],
  "chart-3": ["chart-3"],
  "chart-4": ["chart-4"],
  "chart-5": ["chart-5"],
} as const satisfies Record<string, readonly string[]>;

type DrawnToken = keyof typeof DRAWN_FROM;
const CHART_TOKENS = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"] as const satisfies readonly DrawnToken[];
const DRAWN_TOKENS = Object.keys(DRAWN_FROM) as DrawnToken[];

/** The tokens without which there is nothing to draw: the page and its ink. */
export const REQUIRED_TOKENS = ["background", "foreground"] as const satisfies readonly DrawnToken[];

/** A token the specimen drew from another token, because the theme has none of that name. */
export interface Substitution {
  mode: Polarity;
  token: string;
  /** The token it was drawn from, or null when none fits and the element is drawn as an unfilled dashed frame. */
  from: string | null;
}

/**
 * A token's colour as written: its opaque sRGB hex and its alpha. It is composited only when drawn,
 * over whatever the element sits on, as the audit composites an ink over the surface of its pair.
 */
export interface Colour {
  hex: string;
  alpha: number;
}

/** One panel: a mode's colours, its text, and what was drawn in place of a missing token. */
export interface Panel {
  polarity: Polarity;
  /** Each drawn token's colour, or null when nothing could stand in for it. */
  colours: Record<DrawnToken, Colour | null>;
  /** The ink on the destructive button: the theme's own, or null for shadcn's white. */
  destructiveInk: Colour | null;
  /** The name each drawn token was read from, for the token footer. */
  sources: Record<DrawnToken, string | null>;
  text: PanelText;
  substitutions: Substitution[];
}

/**
 * Picks each drawn token's colour from a mode's hex colours, falling back along `DRAWN_FROM`.
 * Returns undefined when the mode has no page or no ink.
 */
function drawMode(polarity: Polarity, hex: Record<string, Colour>): Pick<Panel, "colours" | "sources" | "substitutions" | "destructiveInk"> | undefined {
  const colours = {} as Record<DrawnToken, Colour | null>;
  const sources = {} as Record<DrawnToken, string | null>;
  const substitutions: Substitution[] = [];
  for (const token of DRAWN_TOKENS) {
    const from = DRAWN_FROM[token].find((name) => hex[name] !== undefined) ?? null;
    colours[token] = from === null ? null : hex[from]!;
    sources[token] = from;
    if (from !== token) substitutions.push({ mode: polarity, token, from });
  }
  if (REQUIRED_TOKENS.some((t) => colours[t] === null)) return undefined;
  const destructiveInk = hex["destructive-foreground"] ?? hex["danger-ink"] ?? null;
  return { colours, sources, substitutions, destructiveInk };
}

/**
 * Each mode's audit pill, from that mode's own pairs and the report's coverage that belongs to no
 * mode: `Audit fail` when one of its required pairs fails; `Audit incomplete` when one could not be
 * measured, it has none, or a colour token was skipped in an unsupported conditional rule that the
 * audit places in no mode (or in this one); otherwise `✓ n/n <standard>`. A mode that is not drawn
 * has no pill, so a report that fails only there shows in the result's `audit.status`, not in a pill.
 */
function auditPills(report: AuditReport, modes: readonly Polarity[]): Record<Polarity, string> {
  const pills = {} as Record<Polarity, string>;
  for (const mode of modes) {
    const required = report.pairs.filter((p) => p.mode === mode && p.required);
    const unmeasured =
      required.length === 0 ||
      report.coverage.unverifiedPairs.some((p) => p.mode === mode && p.required) ||
      report.coverage.skippedTokens.some((t) => t.reason === "unsupported-conditional-at-rule" && (t.mode === "unknown" || t.mode === mode));
    pills[mode] = required.some((p) => !p.pass) ? "Audit fail" : unmeasured ? "Audit incomplete" : `✓ ${required.length}/${required.length} ${report.standard}`;
  }
  return pills;
}

/**
 * The footer naming the colours that carry the brand (primary, accent, ring) under the names the
 * theme gave them, each name once: a token drawn for two of them is listed once.
 */
function tokenFooter(panel: Pick<Panel, "colours" | "sources">): string {
  const named = new Map<string, string>();
  for (const t of ["primary", "accent", "ring"] as const) {
    const name = panel.sources[t] ?? t;
    if (!named.has(name)) named.set(name, panel.colours[t]?.hex ?? "none");
  }
  return [...named].map(([name, hex]) => `${name}=${hex}`).join(" · ");
}

/** The two panels of a theme theme-book built. */
export function builtThemePanels(theme: BuiltTheme, label: { name: string; subtitle: string }): Panel[] {
  const pills = auditPills(theme.audit, ["light", "dark"]);
  return (["light", "dark"] as const).map((polarity) => {
    const tokens = theme[polarity];
    const hex = Object.fromEntries(Object.entries(tokens).map(([k, v]) => [k, { hex: v.hex, alpha: 1 }]));
    const drawn = drawMode(polarity, hex);
    if (drawn === undefined) throw new Error(`the ${theme.preset} preset built a ${polarity} mode with no page or no ink`);
    const charts = drawn.substitutions.filter((s) => s.token.startsWith("chart-")).length;
    return {
      polarity,
      ...drawn,
      text: {
        title: `${fit(label.name, MAX_TITLE - 8)} · ${polarity === "light" ? "Light" : "Dark"}`,
        subtitle: fit(label.subtitle, MAX_SUBTITLE),
        audit: pills[polarity],
        seed: fit(`theme-book --seed ${theme.rawSeeds[0]!}`, MAX_COMMAND),
        tokens: tokenFooter(drawn),
        chartTitle:
          charts === 0
            ? `Chart series (chart-1..5 · min OKLab Δ=${theme.chartDiagnostics[polarity].minOklabDist})`
            : `Chart series (${5 - charts} of 5 chart-* tokens)`,
      },
    };
  });
}

/**
 * A token's raw CSS colour as the specimen holds it, or undefined when it is no colour. A colour
 * outside sRGB is gamut-mapped by chroma, as a browser shows a clipped colour; its alpha is kept
 * apart, for `paint` to composite over whatever the element is drawn on.
 */
function drawableColour(raw: string): Colour | undefined {
  if (raw.startsWith("__ERR__:")) return undefined;
  const normalized = normalizeCssColorInput(raw);
  const parsed = parse(normalized);
  if (parsed === undefined) return undefined;
  return { hex: toSafeHex(normalized), alpha: Math.max(0, Math.min(1, parsed.alpha ?? 1)) };
}

/** A mode's tokens as the colours the specimen draws. */
function modeHex(raw: Record<string, string>): Record<string, Colour> {
  const out: Record<string, Colour> = {};
  for (const [token, value] of Object.entries(raw)) {
    const colour = drawableColour(value);
    if (colour !== undefined) out[token] = colour;
  }
  return out;
}

/**
 * The hex an element shows: its colour composited in sRGB over `under`, the hex it is drawn on, as
 * the audit composites an ink over the surface of its pair. An opaque colour is its own hex.
 */
function paint(colour: Colour, under: string): string {
  if (colour.alpha >= 1) return colour.hex;
  const fg = parse(colour.hex)!;
  const bg = parse(under)!;
  const a = colour.alpha;
  const mix = (f: number, b: number) => f * a + b * (1 - a);
  if (fg.mode !== "rgb" || bg.mode !== "rgb") throw new Error(`expected hex colours, got ${colour.hex} over ${under}`);
  return formatHex({ mode: "rgb", r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b) }).toLowerCase();
}

/** The modes of a token file that have a page and an ink to draw, light first. */
export function drawableModes(parsed: TokenMapWithMeta): Polarity[] {
  return (["light", "dark"] as const).filter((m) => drawMode(m, modeHex(parsed[m])) !== undefined);
}

/**
 * The panels of a token file: one per mode that has a page and an ink, so a light-only file draws
 * one. `name` is the file's name as the reader should see it.
 */
export function tokenFilePanels(parsed: TokenMapWithMeta, report: AuditReport, name: string): Panel[] {
  const modes = drawableModes(parsed);
  const pills = auditPills(report, modes);
  return modes.map((polarity) => {
    const hex = modeHex(parsed[polarity]);
    const drawn = drawMode(polarity, hex)!;
    const charts = drawn.substitutions.filter((s) => s.token.startsWith("chart-")).length;
    const label = polarity === "light" ? "Light" : "Dark";
    const stem = fit(name, MAX_TITLE - label.length - 3);
    return {
      polarity,
      ...drawn,
      text: {
        title: `${stem} · ${label}`,
        subtitle: fit(`${Object.keys(hex).length} colour tokens · ${drawn.substitutions.length} drawn from another token`, MAX_SUBTITLE),
        audit: pills[polarity],
        seed: fit(`theme-book specimen ${name}`, MAX_COMMAND),
        tokens: tokenFooter(drawn),
        chartTitle: charts === 0 ? "Chart series (chart-1..5)" : `Chart series (${5 - charts} of 5 chart-* tokens)`,
      },
    };
  });
}

/** The attributes of an element drawn for a token the theme lacks: an unfilled dashed frame in the edge colour. */
function dashedFrame(edge: string): string {
  return `fill="none" stroke="${edge}" stroke-width="1" stroke-dasharray="4 3"`;
}

function renderPanel(panel: Panel, x: number, y: number): string {
  const { w, h } = SPECIMEN_PANEL;
  const { polarity, text } = panel;
  // Each element is composited as evaluateAudit composites its pair: a translucent surface (card,
  // muted, a button, the chip, a bar) and an edge (border, ring) over the mode's page; an ink over
  // the surface it is drawn on. Every token but destructive and chart-N can be drawn from the page or
  // its ink, so it is never null. The page is the bottom layer: its own alpha is not drawn.
  const on = (key: DrawnToken, under: string) => paint(panel.colours[key]!, under);
  const page = panel.colours.background!.hex;
  const card = on("card", page);
  const muted = on("muted", page);
  const field = on("background", card);
  const primary = on("primary", page);
  const secondary = on("secondary", page);
  const accent = on("accent", page);
  const border = on("border", page);
  const box = Object.fromEntries(panelLayout(w, h, text).map((b) => [b.id, b]));
  const r = (id: string) => box[id]!;
  const cx = (id: string) => r(id).x + r(id).w / 2;
  const cy = (id: string) => r(id).y + r(id).h / 2 + 4;

  return `
  <g transform="translate(${x}, ${y})">
    <!-- Panel background -->
    <rect x="0" y="0" width="${w}" height="${h}" rx="14" fill="${page}" stroke="${border}" stroke-width="1.5"/>

    <!-- Top header row -->
    <text x="${r("title").x}" y="${r("title").baseline}" font-size="16" font-weight="700" fill="${on("foreground", page)}">${esc(text.title)}</text>
    <text x="${r("subtitle").x}" y="${r("subtitle").baseline}" font-size="11.5" fill="${on("muted-foreground", page)}">${esc(text.subtitle)}</text>

    <!-- Audit pill -->
    <rect x="${r("audit-pill").x}" y="${r("audit-pill").y}" width="${r("audit-pill").w}" height="${r("audit-pill").h}" rx="12" fill="${muted}" stroke="${border}" stroke-width="1"/>
    <text x="${cx("audit-pill")}" y="${cy("audit-pill")}" text-anchor="middle" font-size="11" font-weight="600" fill="${on("muted-foreground", muted)}">${esc(text.audit)}</text>

    <!-- Nested Card -->
    <rect x="${r("card").x}" y="${r("card").y}" width="${r("card").w}" height="${r("card").h}" rx="10" fill="${card}" stroke="${border}" stroke-width="1"/>
    <text x="${r("card-title").x}" y="${r("card-title").baseline}" font-size="13.5" font-weight="600" fill="${on("card-foreground", card)}">${esc(r("card-title").text!)}</text>
    <text x="${r("card-body").x}" y="${r("card-body").baseline}" font-size="11.5" fill="${on("muted-foreground", card)}">${esc(r("card-body").text!)}</text>

    <!-- Input with focus ring -->
    <rect x="${r("input").x}" y="${r("input").y}" width="${r("input").w}" height="${r("input").h}" rx="6" fill="${field}" stroke="${on("ring", page)}" stroke-width="2"/>
    <text x="${r("input").x + 12}" y="${cy("input")}" font-size="11.5" fill="${on("foreground", field)}">${esc(text.seed)}</text>

    <!-- Accent hover badge beside input -->
    <rect x="${r("accent").x}" y="${r("accent").y}" width="${r("accent").w}" height="${r("accent").h}" rx="6" fill="${accent}" stroke="${border}" stroke-width="1"/>
    <text x="${cx("accent")}" y="${cy("accent")}" text-anchor="middle" font-size="11.5" font-weight="500" fill="${on("accent-foreground", accent)}">Draft</text>

    <!-- Primary + Secondary Buttons -->
    <rect x="${r("primary").x}" y="${r("primary").y}" width="${r("primary").w}" height="${r("primary").h}" rx="6" fill="${primary}"/>
    <text x="${cx("primary")}" y="${cy("primary")}" text-anchor="middle" font-size="12" font-weight="600" fill="${on("primary-foreground", primary)}">Publish</text>

    <rect x="${r("secondary").x}" y="${r("secondary").y}" width="${r("secondary").w}" height="${r("secondary").h}" rx="6" fill="${secondary}" stroke="${border}" stroke-width="1"/>
    <text x="${cx("secondary")}" y="${cy("secondary")}" text-anchor="middle" font-size="12" font-weight="500" fill="${on("secondary-foreground", secondary)}">Preview</text>
${destructiveButton(panel, r("destructive"), cx("destructive"), cy("destructive"), card, polarity)}
    <!-- Inline token footer inside card -->
    <text x="${r("tokens").x}" y="${r("tokens").baseline}" font-size="10.5" font-family="${MONO}" fill="${on("muted-foreground", card)}">${esc(text.tokens)}</text>

    <!-- 5-Bar Chart (chart-1..5) -->
    <text x="${r("chart-title").x}" y="${r("chart-title").baseline}" font-size="11.5" font-weight="600" fill="${on("foreground", page)}">${esc(text.chartTitle)}</text>
    <line x1="${r("chart").x}" y1="${AXIS_Y}" x2="${r("chart").x + r("chart").w}" y2="${AXIS_Y}" stroke="${border}" stroke-width="1"/>
    ${BAR_HEIGHTS.map((_, idx) => {
      const bar = r(`bar-${idx + 1}`);
      const label = r(`bar-label-${idx + 1}`);
      const fill = panel.colours[CHART_TOKENS[idx]!];
      return `
    <rect x="${bar.x}" y="${bar.y}" width="${bar.w}" height="${bar.h}" rx="5" ${fill === null ? dashedFrame(border) : `fill="${paint(fill, page)}"`}/>
    <text x="${label.x + label.w / 2}" y="${label.baseline}" text-anchor="middle" font-size="10" font-family="${MONO}" fill="${on("muted-foreground", page)}">${esc(label.text!)}</text>`;
    }).join("")}
  </g>`;
}

/** The destructive button, drawn on the card (`card` is the card's painted hex); its fill composites over the page, as the audit's does. */
function destructiveButton(panel: Panel, b: LayoutBox, cx: number, cy: number, card: string, polarity: Polarity): string {
  const page = panel.colours.background!.hex;
  const rect = `x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6"`;
  const label = (ink: string) => `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${ink}">Revoke token</text>`;
  const destructive = panel.colours.destructive;
  if (destructive === null) {
    return `
    <!-- Destructive button: the theme has no destructive or danger token, so it is an unfilled dashed frame. -->
    <rect ${rect} ${dashedFrame(paint(panel.colours.border!, page))}/>
    ${label(paint(panel.colours.foreground!, card))}
`;
  }
  if (panel.destructiveInk !== null) {
    const fill = paint(destructive, page);
    return `
    <!-- Destructive button, drawn with the theme's own ink on its destructive fill. -->
    <rect ${rect} fill="${fill}"/>
    ${label(paint(panel.destructiveInk, fill))}
`;
  }
  return `
    <!-- Destructive button, as shadcn's Button variant="destructive" draws it: white text on
         bg-destructive in light, on bg-destructive/60 over the page in dark. Stock shadcn has no
         destructive-foreground. -->
    <rect ${rect} fill="${page}"/>
    <rect ${rect} fill="${paint(destructive, page)}" fill-opacity="${polarity === "dark" ? 0.6 : 1}"/>
    ${label("#ffffff")}
`;
}

/** The specimen: one row per entry, its panels side by side, with one gutter all round. */
export function specimenSvg(rows: Panel[][], ariaLabel: string): string {
  const { w: PW, h: PH } = SPECIMEN_PANEL;
  const G = GUTTER;
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const W = G + columns * (PW + G);
  const H = G + rows.length * (PH + G);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(ariaLabel)}">
  <style>
    text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  </style>
${rows
  .map((row, i) => {
    const y = G + i * (PH + G);
    return row.map((panel, j) => `  ${renderPanel(panel, G + j * (PW + G), y)}`).join("\n");
  })
  .join("\n")}
</svg>
`;
}
