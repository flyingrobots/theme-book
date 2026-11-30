import { describe, expect, test } from "bun:test";
import { SPECIMEN_THEMES, specimenLayouts } from "../scripts/specimen";
import { evaluateAudit, parseTokensFromText } from "../src/audit";
import { panelLayout, SPECIMEN_PANEL, tokenFilePanels, type LayoutBox } from "../src/specimen";

// The README's specimen is the first thing a reader sees. Its geometry comes from
// panelLayout(), so overlap is checked here rather than by eye.

const CARD_PADDING = 12;
const GAP = 4;

function overlaps(a: LayoutBox, b: LayoutBox, gap: number): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

function inside(child: LayoutBox, parent: { x: number; y: number; w: number; h: number }, pad: number): boolean {
  return (
    child.x >= parent.x + pad &&
    child.y >= parent.y + pad &&
    child.x + child.w <= parent.x + parent.w - pad &&
    child.y + child.h <= parent.y + parent.h - pad
  );
}

describe("specimen layout", () => {
  const layouts = specimenLayouts();

  test("draws every specimen theme as a light and dark pair", () => {
    expect(layouts.map((l) => l.name)).toEqual(SPECIMEN_THEMES.flatMap(({ name }) => [`${name} light`, `${name} dark`]));
  });

  for (const { name, boxes } of layouts) {
    test(`${name}: no two elements in the same container overlap`, () => {
      const clashes: string[] = [];
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]!;
          const b = boxes[j]!;
          if (a.parent !== b.parent) continue;
          if (overlaps(a, b, GAP)) clashes.push(`${a.id} × ${b.id}`);
        }
      }
      expect(clashes).toEqual([]);
    });

    test(`${name}: every element stays inside its container`, () => {
      const panel = { x: 0, y: 0, w: SPECIMEN_PANEL.w, h: SPECIMEN_PANEL.h };
      const byId = Object.fromEntries(boxes.map((b) => [b.id, b]));
      const escapes: string[] = [];
      for (const b of boxes) {
        const parent = b.parent === "panel" ? panel : byId[b.parent]!;
        const pad = b.parent === "card" ? CARD_PADDING : b.parent === "panel" ? 16 : 0;
        if (!inside(b, parent, pad)) escapes.push(`${b.id} outside ${b.parent}`);
      }
      expect(escapes).toEqual([]);
    });
  }
});

describe("specimen layout for a token file", () => {
  // A file name long enough to run past the audit pill and out of the panel unless the title is cut.
  const name = `${"a-very-long-design-system-name-".repeat(4)}tokens.css`;
  const css = ":root { --background: #ffffff; --foreground: #111111; }\n.dark { --background: #111111; --foreground: #ffffff; }\n";
  const parsed = parseTokensFromText(css, name);
  const panels = tokenFilePanels(parsed, evaluateAudit(parsed), name);

  for (const panel of panels) {
    test(`${panel.polarity}: a long file name stays inside the panel and clear of the audit pill`, () => {
      const boxes = panelLayout(SPECIMEN_PANEL.w, SPECIMEN_PANEL.h, panel.text);
      const byId = Object.fromEntries(boxes.map((b) => [b.id, b]));
      const panelBox = { x: 0, y: 0, w: SPECIMEN_PANEL.w, h: SPECIMEN_PANEL.h };
      const clashes = boxes
        .filter((b) => b.parent === "panel" && b.id !== "title" && overlaps(byId.title!, b, GAP))
        .map((b) => `title × ${b.id}`);
      if (!inside(byId.title!, panelBox, 16)) clashes.push("title outside panel");
      expect(clashes).toEqual([]);
    });
  }
});

describe("a file name outside the Basic Multilingual Plane (Baker Street F-8)", () => {
  // A cut through a surrogate pair leaves half a character, which an SVG cannot hold.
  const name = `${"🎨".repeat(60)}.css`;
  const css = ":root { --background: #ffffff; --foreground: #111111; }\n";
  const parsed = parseTokensFromText(css, name);
  const [panel] = tokenFilePanels(parsed, evaluateAudit(parsed), name);
  const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

  test("is shortened by whole characters in the title and the command", () => {
    const broken = Object.entries(panel!.text).filter(([, v]) => loneSurrogate.test(v)).map(([k]) => k);
    expect({ broken, cut: panel!.text.title.endsWith("… · Light") }).toEqual({ broken: [], cut: true });
  });
});
