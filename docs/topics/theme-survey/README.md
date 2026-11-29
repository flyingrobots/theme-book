# The theme survey

The theme survey measures real themes one mode at a time, as closed systems: a light theme's page, ink and accents against each other, with no reference to its dark mode. It exists to test which rules designers actually keep, before theme-book checks a theme against them or carries them from one mode to the other. The data and the code are in [`scripts/benchmark/survey/`](../../../scripts/benchmark/survey), and `test/survey.test.ts` recomputes every number on this page from the committed data.

## What it measures

| Dataset | What | Page, ink, accents | Selection |
| --- | --- | --- | --- |
| VS Code Marketplace | The top 50 light and top 50 dark themes by installs, captured 2026-11-29 | `editor.background`, `editor.foreground`, and eight syntax colours resolved by TextMate scope (keyword, string, function, type, number, language constant, tag, attribute) | One theme per extension per polarity, so a pack of recoloured variants counts once; near-clones of an earlier theme dropped |
| base16 | 339 schemes from [tinted-theming/schemes](https://github.com/tinted-theming/schemes) at `fde4a9b` (96 light, 243 dark) | `base00`, `base05`, and the accents `base08` to `base0E` | A family of schemes sharing one accent set counts once |
| Flexoki | [Flexoki](https://github.com/kepano/flexoki)'s own VS Code themes at `8d723ba`, light and dark | As for the Marketplace | Both modes |
| Radix Colors | [Radix Colors](https://github.com/radix-ui/colors)' 31 scales at `dbdb854`, each designed in light and in dark, 12 steps with fixed roles | Not a theme: each step is a role (1 the app background, 9 the solid fill, 11 and 12 text) | The 25 chromatic scales |

_Table 1. The datasets. Each record names its source, version and licence; only measured colours are stored, never theme files._

Polarity is measured, not declared: a page with OKLCH lightness below 0.5 is dark. One Marketplace theme declares itself dark but has a white editor.

## What designers keep within one mode

| Rule | VS Code light | VS Code dark | base16 light | base16 dark |
| --- | --- | --- | --- | --- |
| The page is nearly grey (OKLCH chroma ≤ 0.055) | 48/50 | 47/50 | 94/96 | 235/243 |
| Ink clears 4.5:1 on the page | 44/50 | 49/50 | 90/96 | 229/243 |
| Ink clears APCA Lc 60 on the page | 46/50 | 40/50 | 92/96 | 168/243 |
| Comments are dimmer than ink | 48/50 | 50/50 | 95/96 | 239/243 |
| Every accent clears 3:1 on the page | 20/50 | 50/50 | 35/95 | 192/242 |
| Every accent clears APCA Lc 45 on the page | 30/50 | 13/50 | 49/95 | 43/242 |
| Ink out-contrasts every accent | 41/50 | 23/50 | 82/95 | 139/242 |
| Ink out-contrasts every accent, in APCA | 42/50 | 23/50 | 84/95 | 139/242 |
| Accents share a lightness band (spread ≤ 0.06) | 20/50 | 13/50 | 53/95 | 103/242 |
| No two hued accents within 17° | 23/50 | 33/50 | 54/92 | 124/237 |

_Table 2. Themes that keep each rule, over the themes where it can be measured. Contrast in WCAG 2 and in APCA (|Lc|, at theme-book's audit thresholds: 60 for text, 45 for non-text); OKLCH lightness and chroma._

Three rules hold almost everywhere: the page is nearly grey, comments are dimmer than ink, and ink clears 4.5:1 in WCAG (in APCA, fewer dark themes clear Lc 60; see below). Two findings concern the polarities, and they show why contrast must be read in both measures (`AGENTS.md`):

- **WCAG and APCA disagree about accents.** By WCAG the weakest accent is far stronger in dark: its median contrast on the page is 2.66:1 in light Marketplace themes and 4.60:1 in dark ones. By APCA it is weaker in dark: Lc 49 in light and Lc 41 in dark (base16: Lc 46 and Lc 34). WCAG 2 overrates light marks on a dark page, so its apparent asymmetry is the measure's, not the designers'. Perceptually, designers keep accents no stronger in dark than in light, and often weaker.
- **Ink stops being the strongest mark in dark, in both measures.** In light themes the ink out-contrasts every accent in 84% (Marketplace) and 88% (base16) by APCA; in dark themes, 46% and 57%. WCAG gives nearly the same counts.

Dark ink is also weaker in APCA: its median is Lc 79 in dark Marketplace themes against Lc 88 in light ones, and 10 of 50 dark themes fall below Lc 60 while passing WCAG's 4.5:1 almost everywhere.

The accents sit in a band of lightness that is higher in dark (median accent lightness 0.60 in light Marketplace themes, 0.78 in dark; base16 0.60 and 0.72), but how tight the band is varies: its median spread is 0.056 to 0.072 across the four sets, and a fixed threshold of 0.06 fits only 26% to 56% of themes, depending on the set. Hue spacing is not a rule at all: code themes often give related scopes two shades of one hue.

## How designed pairs move from light to dark

Radix designs every scale twice, in light and in dark, so its pairs show a designer's move for each role. Table 3 gives the change in OKLCH lightness from light to dark for each step, across the 25 chromatic scales.

| Step | Role | Lightness change, median | Range across scales | Same colour in both modes |
| --- | --- | --- | --- | --- |
| 1 | App background | −0.81 | −0.82 to −0.80 | 0/25 |
| 3 | Component background | −0.69 | −0.71 to −0.69 | 0/25 |
| 6 | Subtle border | −0.47 | −0.50 to −0.43 | 0/25 |
| 8 | Strong border | −0.20 | −0.24 to −0.17 | 0/25 |
| 9 | Solid fill | 0 | 0 to 0 | 25/25 |
| 10 | Solid fill, hovered | +0.07 | +0.05 to +0.08 | 0/25 |
| 11 | Text, lower contrast | +0.26 | +0.20 to +0.33 | 0/25 |
| 12 | Text, higher contrast | +0.58 | +0.55 to +0.60 | 0/25 |

_Table 3. Radix Colors, light to dark, by step. `summary.json` has all twelve steps, with chroma and hue._

The move depends on the role and hardly at all on the hue: every scale's step 1 moves within 0.02 of every other's. Surfaces darken a lot, borders less, text lightens, and the solid fill (step 9) is the same colour in both modes. Flexoki's syntax colours, which are text on the page, move the same way as Radix's text steps: each lightens by 0.09 to 0.18 with chroma within ±0.035 and hue within 8°.

## Limits

- Popularity is not design quality: install counts rank what people use.
- Syntax colours are text on the page, not interface accents, so the accent rules describe text-like colours.
- `editor.foreground` is not always a theme's main text colour; some themes colour most code by scope.
- base16's eight fixed accent hues shape its numbers.
- Two Marketplace themes could not be read (an `include` that loops, and a malformed `.tmTheme`), and are recorded in `vscode.json`.

## Recapture

```bash
bun scripts/benchmark/survey/capture.ts --cache <dir>
```

It needs the network and `unzip`, writes the data and `summary.json`, and records the date. The Marketplace ranking moves, so a recapture is a new snapshot; review its diff like any golden. `bun scripts/benchmark/survey/report.ts --write` recomputes `summary.json` from the committed data alone.
