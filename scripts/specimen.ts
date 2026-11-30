#!/usr/bin/env bun
/**
 * Generate the README's specimen (docs/specimen.svg): nine palettes, each built by
 * `buildThemeBook()` across two moods and drawn as a light and dark pair. The drawing is
 * `src/specimen.ts`, which `theme-book specimen` draws through too; this script holds only the
 * list of themes and where the figure goes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { buildThemeBook } from "../src/books";
import { builtThemePanels, panelLayout, SPECIMEN_PANEL, specimenSvg, type LayoutBox, type Panel } from "../src/specimen";

/** A theme the specimen shows: its palette, the mood it is built in, and a name for its row. */
interface SpecimenTheme {
  name: string;
  seeds: string[];
  mood: "corporate" | "freak";
  note: string;
}

export const SPECIMEN_THEMES: SpecimenTheme[] = [
  { name: "Owl Coral", seeds: ["#e88e8d", "#79cce2", "#d1a45f", "#60bd90", "#cfa0e8", "#292c2f"], mood: "corporate", note: "coral, blue, ochre, green, violet, charcoal" },
  { name: "Owl Coral, loud", seeds: ["#e88e8d", "#79cce2", "#d1a45f", "#60bd90", "#cfa0e8", "#292c2f"], mood: "freak", note: "the same palette, as fidelity" },
  { name: "Corporate", seeds: ["#ffffff", "#edeeeb", "#ccc7bf", "#31393c", "#3e96f4"], mood: "corporate", note: "white, fog, stone, charcoal, one blue" },
  { name: "Paper & ink", seeds: ["#0274bd", "#e9e6dd", "#c4ad9d", "#000000", "#f57251"], mood: "freak", note: "blue, paper, taupe, black, coral" },
  { name: "Merino", seeds: ["#f5eedd", "#84b3ce", "#16587b"], mood: "corporate", note: "Merino, Rock Blue, Venice Blue" },
  { name: "Vista & Oxford", seeds: ["#92acff", "#0e0929"], mood: "corporate", note: "a duotone: Vista Blue, Blue Oxford" },
  { name: "Dusty rose", seeds: ["#6d6875", "#b5838d", "#e5989b", "#ffb4a2", "#ffcdb2"], mood: "corporate", note: "Salt Box to Romantic, five dusty roses" },
  { name: "Black & white", seeds: ["#ffffff", "#000000"], mood: "corporate", note: "no hue at all" },
  { name: "Memphis", seeds: ["#f31685", "#f3c716", "#16f3dd", "#f33416", "#8c16f3"], mood: "freak", note: "pink, yellow, turquoise, tomato, violet" },
];

/** Each specimen theme's two panels, light then dark. */
export function specimenRows(): { name: string; panels: Panel[] }[] {
  return SPECIMEN_THEMES.map(({ name, seeds, mood, note }) => ({
    name,
    panels: builtThemePanels(buildThemeBook({ seeds, preset: "shadcn", mood, generator: "rampensau" }), { name, subtitle: `${note} · mood=${mood}` }),
  }));
}

/** The layout of every panel the specimen draws, for the overlap test. */
export function specimenLayouts(): { name: string; boxes: LayoutBox[] }[] {
  const { w, h } = SPECIMEN_PANEL;
  return specimenRows().flatMap(({ name, panels }) => panels.map((p) => ({ name: `${name} ${p.polarity}`, boxes: panelLayout(w, h, p.text) })));
}

/** Every theme as a pair: light on the left, dark on the right, one row each. */
export function generateSpecimenSvg(): string {
  const rows = specimenRows();
  return specimenSvg(
    rows.map((r) => r.panels),
    `theme-book UI specimen: ${rows.length} themes, each as a light and dark pair`,
  );
}

if (import.meta.main) {
  const outPath = resolve(import.meta.dir, "..", "docs", "specimen.svg");
  mkdirSync(dirname(outPath), { recursive: true });
  const svg = generateSpecimenSvg();
  writeFileSync(outPath, svg, "utf8");
  console.log(`wrote ${outPath} (${svg.length} bytes)`);
}
