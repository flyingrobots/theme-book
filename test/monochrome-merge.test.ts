// Merging a real monochrome theme into a real unedited shadcn stylesheet (flyingrobots/theme-book#85).
// Stand-in input, approved by James: the palette is the `monochrome-dark` background and
// foreground of anotherglitchinthematrix/monochrome (MIT). The stylesheet is
// test/fixtures/shadcn-stock-index.css, the unedited output of the shadcn CLI. The expectations
// are the merge contract written out by hand: the colours change, and every token the theme does
// not set is kept byte for byte.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildThemeBook } from "../src/books";
import { mergeTheme } from "../src/merge";
import { renderThemeCss } from "../src/render";

const STOCK = readFileSync(join(import.meta.dir, "fixtures", "shadcn-stock-index.css"), "utf8");
const KEPT = /--(radius|font-|shadow)/;

function keptLines(text: string): string[] {
  return text.split("\n").filter((line) => KEPT.test(line));
}

describe("mergeTheme: a monochrome theme over the stock shadcn stylesheet", () => {
  const built = buildThemeBook({
    seeds: ["#EBEBEB", "#101010"],
    preset: "shadcn",
    mood: "neutral",
    generator: "oklch",
    standard: "wcag-aa",
  });
  const theme = renderThemeCss(built);

  test("the theme's colour tokens replace the stock values", () => {
    const merged = mergeTheme(STOCK, theme).text;
    expect(merged).toContain("--background: oklch(0.994 0 0);");
    expect(merged).toContain("--background: oklch(0.0847 0 0);");
    expect(merged).not.toBe(STOCK);
  });

  test("radius, font stacks and shadows survive byte for byte", () => {
    const merged = mergeTheme(STOCK, theme).text;
    expect(keptLines(merged)).toEqual(keptLines(STOCK));
    expect(keptLines(STOCK).length).toBeGreaterThan(0);
  });
});
