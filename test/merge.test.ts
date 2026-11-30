// Merging a theme into a stylesheet that already exists (flyingrobots/theme-book#16).
// Oracle for every expected text here: the issue's acceptance criteria, written out by hand. A
// token the theme sets has its value rewritten where it stands, in every block of its mode; a
// token the theme sets and a block lacks is added at the end of that block; every other byte of
// the stylesheet is kept as written.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildThemeBook } from "../src/books";
import { mergeTheme } from "../src/merge";
import { renderThemeCss } from "../src/render";
import { StylesheetSyntaxError } from "../src/stylesheet-source";

/** A theme as `renderThemeCss` writes it, small enough to read every expected text by eye. */
const HEADER = [
  '/* theme-book theme --seed "#2563eb" --preset shadcn --mood neutral --generator oklch --standard wcag-aa */',
  "/* theme-book v0.6.0 · design-book v0.26.0+main.2d80b33 · audit=pass (wcag-aa) */",
].join("\n");
const THEME = `${HEADER}
:root {
  --background: oklch(1 0 0);
  --primary: oklch(0.5 0.2 260);
}

.dark {
  --background: oklch(0.15 0 0);
  --primary: oklch(0.7 0.15 260);
}
`;

describe("mergeTheme: the tokens the theme sets are replaced, every other token is kept", () => {
  test("a stylesheet's --radius, font stack and shadow survive while its colours change", () => {
    const stylesheet = `:root {
  --radius: 0.625rem;
  --font-sans: "Geist", ui-sans-serif, sans-serif;
  --background: oklch(0.99 0 0);
  --shadow-sm: 0 1px 2px 0 hsl(0 0% 0% / 0.1);
  --primary: oklch(0.2 0 0);
}

.dark {
  --background: oklch(0.1 0 0);
  --primary: oklch(0.9 0 0);
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
:root {
  --radius: 0.625rem;
  --font-sans: "Geist", ui-sans-serif, sans-serif;
  --background: oklch(1 0 0);
  --shadow-sm: 0 1px 2px 0 hsl(0 0% 0% / 0.1);
  --primary: oklch(0.5 0.2 260);
}

.dark {
  --background: oklch(0.15 0 0);
  --primary: oklch(0.7 0.15 260);
}
`);
  });

  test("the merge counts the declarations it replaced, preserved and added", () => {
    const stylesheet = `:root {
  --radius: 0.625rem;
  --background: oklch(0.99 0 0);
}

.dark {
  --background: oklch(0.1 0 0);
  --ring: oklch(0.5 0 0);
}
`;
    // Replaced: --background twice. Preserved: --radius and --ring. Added: --primary in each block.
    expect(mergeTheme(stylesheet, THEME).report).toEqual({ replaced: 2, preserved: 2, added: 2 });
  });

  test("unrelated rules, at-rules, comments and unknown tokens survive byte for byte", () => {
    const stylesheet = `@import "tailwindcss";
/* Brand tokens. Colours come from theme-book; the rest is ours. */

@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: var(--background);
  --font-sans: "Geist", sans-serif; /* the stack */
}

:root {
  /* surfaces */
  --background: oklch(0.99 0 0); /* page */
  --brand-glow: 0 0 12px hotpink;
}

.dark {
  --background: oklch(0.1 0 0);
}

@layer base {
  body { background: var(--background); }
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
@import "tailwindcss";
/* Brand tokens. Colours come from theme-book; the rest is ours. */

@custom-variant dark (&:is(.dark *));

@theme inline {
  --color-background: var(--background);
  --font-sans: "Geist", sans-serif; /* the stack */
}

:root {
  /* surfaces */
  --background: oklch(1 0 0); /* page */
  --brand-glow: 0 0 12px hotpink;
  --primary: oklch(0.5 0.2 260);
}

.dark {
  --background: oklch(0.15 0 0);
  --primary: oklch(0.7 0.15 260);
}

@layer base {
  body { background: var(--background); }
}
`);
  });

  test("a block no mode rule reads keeps a token the theme sets, and an unrelated html rule gains none", () => {
    const stylesheet = `:root {
  --background: oklch(0.99 0 0);
  --primary: oklch(0.2 0 0);
}

@media (min-width: 640px) {
  :root {
    --primary: red;
  }
}

html {
  font-size: 16px;
}

.dark {
  --background: oklch(0.1 0 0);
  --primary: oklch(0.9 0 0);
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
:root {
  --background: oklch(1 0 0);
  --primary: oklch(0.5 0.2 260);
}

@media (min-width: 640px) {
  :root {
    --primary: red;
  }
}

html {
  font-size: 16px;
}

.dark {
  --background: oklch(0.15 0 0);
  --primary: oklch(0.7 0.15 260);
}
`);
  });

  test("!important stays on a replaced value", () => {
    const stylesheet = `:root {
  --background: oklch(0.99 0 0);
  --primary: oklch(0.2 0 0) !important;
}

.dark {
  --background: oklch(0.1 0 0);
  --primary: oklch(0.9 0 0);
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toContain("  --primary: oklch(0.5 0.2 260) !important;\n");
  });
});

describe("mergeTheme: each mode's blocks are merged in place", () => {
  test(":root, .dark and @media (prefers-color-scheme: dark) are each rewritten where they stand", () => {
    const stylesheet = `:root {
  --background: oklch(0.99 0 0);
  --primary: oklch(0.2 0 0);
}

@media (prefers-color-scheme: dark) {
  :root {
    --background: oklch(0.1 0 0);
    --primary: oklch(0.9 0 0);
  }
}

.dark {
  --background: oklch(0.1 0 0);
  --primary: oklch(0.9 0 0);
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
:root {
  --background: oklch(1 0 0);
  --primary: oklch(0.5 0.2 260);
}

@media (prefers-color-scheme: dark) {
  :root {
    --background: oklch(0.15 0 0);
    --primary: oklch(0.7 0.15 260);
  }
}

.dark {
  --background: oklch(0.15 0 0);
  --primary: oklch(0.7 0.15 260);
}
`);
  });

  test("blocks inside @layer are merged inside it, at their own indentation", () => {
    const stylesheet = `@layer base {
  :root {
    --radius: 0.5rem;
    --background: oklch(0.99 0 0);
  }
  .dark {
    --background: oklch(0.1 0 0);
  }
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
@layer base {
  :root {
    --radius: 0.5rem;
    --background: oklch(1 0 0);
    --primary: oklch(0.5 0.2 260);
  }
  .dark {
    --background: oklch(0.15 0 0);
    --primary: oklch(0.7 0.15 260);
  }
}
`);
  });

  test("a mode the stylesheet lacks gets its block after the other mode's, inside the same @layer", () => {
    const stylesheet = `@layer base {
  :root {
    --background: oklch(0.99 0 0);
  }
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
@layer base {
  :root {
    --background: oklch(1 0 0);
    --primary: oklch(0.5 0.2 260);
  }

  .dark {
    --background: oklch(0.15 0 0);
    --primary: oklch(0.7 0.15 260);
  }
}
`);
  });
});

describe("mergeTheme: a token the theme sets is replaced, never duplicated", () => {
  test("a token declared twice in one block is rewritten in both places and not added a third time", () => {
    const stylesheet = `:root {
  --primary: oklch(0.2 0 0);
  --primary: oklch(0.3 0 0);
  --background: oklch(0.99 0 0);
}

.dark { --background: oklch(0.1 0 0); --primary: oklch(0.9 0 0); }
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
:root {
  --primary: oklch(0.5 0.2 260);
  --primary: oklch(0.5 0.2 260);
  --background: oklch(1 0 0);
}

.dark { --background: oklch(0.15 0 0); --primary: oklch(0.7 0.15 260); }
`);
  });

  test("merging the same theme twice gives what merging it once gave", () => {
    const stylesheet = `/* ours */
:root {
  --radius: 0.5rem;
}
`;
    const once = mergeTheme(stylesheet, THEME).text;
    expect(mergeTheme(once, THEME).text).toBe(once);
  });

  test("the recipe comments of an earlier theme are replaced, not stacked", () => {
    const stylesheet = `/* theme-book theme --seed "#000000" --preset shadcn --mood neutral --generator oklch --standard wcag-aa */
/* theme-book v0.5.0 · design-book v0.25.0 · audit=pass (wcag-aa) */
/* book extension acme@1.0.0 · sha256 ${"0".repeat(64)} */
/* ours */
:root {
  --background: oklch(0.99 0 0);
  --primary: oklch(0.2 0 0);
}

.dark {
  --background: oklch(0.1 0 0);
  --primary: oklch(0.9 0 0);
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
/* ours */
:root {
  --background: oklch(1 0 0);
  --primary: oklch(0.5 0.2 260);
}

.dark {
  --background: oklch(0.15 0 0);
  --primary: oklch(0.7 0.15 260);
}
`);
  });
});

describe("mergeTheme: edge files", () => {
  test.each([
    ["an empty file", ""],
    ["a file of whitespace alone", "\n\n  \n"],
  ])("%s becomes the theme as written", (_name, stylesheet) => {
    expect(mergeTheme(stylesheet, THEME)).toEqual({ text: THEME, report: { replaced: 0, preserved: 0, added: 4 } });
  });

  test("a file with only non-colour tokens keeps them and gains the colours and a .dark block", () => {
    const stylesheet = `:root {
  --radius: 0.5rem;
  --font-sans: "Inter", sans-serif;
}
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
:root {
  --radius: 0.5rem;
  --font-sans: "Inter", sans-serif;
  --background: oklch(1 0 0);
  --primary: oklch(0.5 0.2 260);
}

.dark {
  --background: oklch(0.15 0 0);
  --primary: oklch(0.7 0.15 260);
}
`);
  });

  test("a last declaration without a semicolon gets one before the added tokens", () => {
    const stylesheet = `:root { --background: oklch(0.99 0 0) }
`;
    expect(mergeTheme(stylesheet, THEME).text).toBe(`${HEADER}
:root { --background: oklch(1 0 0);
  --primary: oklch(0.5 0.2 260) }

.dark {
  --background: oklch(0.15 0 0);
  --primary: oklch(0.7 0.15 260);
}
`);
  });

  test.each([
    ["a block that never closes", ":root {\n  --primary: red;\n"],
    ["a comment that never closes", ":root { --primary: red; } /* note"],
    ["a } that closes no block", ":root { --primary: red; } }"],
  ])("%s is refused as not CSS, rather than merged", (_name, stylesheet) => {
    expect(() => mergeTheme(stylesheet, THEME)).toThrow(StylesheetSyntaxError);
  });
});

describe("mergeTheme over stock shadcn's stylesheet", () => {
  // Oracle: test/fixtures/shadcn-stock-index.css, captured from `shadcn init` (see
  // test/shadcn-stock.test.ts). Lines 1-50 precede its :root block and lines 119-129 follow its
  // .dark block; neither holds a token the shadcn preset sets.
  const stock = readFileSync(join(import.meta.dir, "fixtures", "shadcn-stock-index.css"), "utf8");
  const theme = buildThemeBook({ seeds: ["#0f766e"], preset: "shadcn", mood: "neutral", generator: "oklch" });
  const stockLines = stock.split("\n");
  let cached: string | undefined;
  /** The merge, made once on first use so that a throw fails the tests rather than the file. */
  const mergedStock = () => (cached ??= mergeTheme(stock, renderThemeCss(theme)).text);

  test("everything before :root and after .dark is kept byte for byte", () => {
    const merged = mergedStock();
    expect(merged).toContain(stockLines.slice(0, 50).join("\n"));
    expect(merged.endsWith(stockLines.slice(118).join("\n"))).toBe(true);
  });

  test("--radius survives in :root", () => {
    expect(mergedStock()).toContain("\n    --radius: 0.625rem;\n");
  });

  test("every token the theme sets is declared once in :root and once in .dark, with the theme's value", () => {
    const merged = mergedStock();
    const count = (name: string, value: string) => merged.split(`    --${name}: ${value};\n`).length - 1;
    const misses = [
      ...theme.lightKeys.filter((k) => count(k, theme.light[k]!.oklch) < 1).map((k) => `light ${k}`),
      ...theme.darkKeys.filter((k) => count(k, theme.dark[k]!.oklch) < 1).map((k) => `dark ${k}`),
    ];
    expect(misses).toEqual([]);
    const declared = (name: string) => merged.split(`    --${name}:`).length - 1;
    expect(theme.lightKeys.filter((k) => declared(k) !== 2)).toEqual([]);
  });
});
