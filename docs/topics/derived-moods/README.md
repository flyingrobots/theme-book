# Derived moods

`--mood corporate` and `--mood freak` build a light theme and a dark theme from one palette, so that the
two read as one theme. The rules were fitted to seven famous light/dark pairs, and a benchmark in this
repository scores them against those themes on every test run.

> [!NOTE]
> Agent-written on 2026-11-27 and not yet reviewed by a human.

## Use it

Give the palette as seeds, the brand color first: the first colored seed (OKLCH chroma 0.04 or more) is the
primary, whatever its lightness, and grey seeds are page and ink material wherever they stand. Both moods are
for the `shadcn` preset only (another preset exits `3`, a usage error), and are built for WCAG AA.

```bash
theme-book theme --seed "#e88e8d" --seed "#79cce2" --seed "#d1a45f" --seed "#60bd90" \
  --seed "#cfa0e8" --seed "#292c2f" --preset shadcn --mood corporate --audit --hex
```

_Listing 1. Owl Coral's palette (coral, blue, ochre, green, violet, charcoal) as a corporate theme._

The first lines of standard output, and the audit's summary on standard error (abridged):

```text
/* theme-book v0.4.0 · design-book v0.26.0+main.2d80b33 · audit=pass (wcag-aa) */
:root {
  --background: #f3f7fc;
  --foreground: #292e34;
  --card: #fcfeff;
  --primary: #c97272;
  --primary-foreground: #000000;
  --secondary: #cfeef7;
  --accent: #dfccea;
  --destructive: #df202e;
  --chart-1: #c97272;
  ...
Contrast Audit [PASS] (wcag-aa): 36 passed, 0 failed, 0 unverified, 6 advisory
```

_Listing 2. Observed output of Listing 1, abridged to the main roles. The ochre and green seeds appear only in
the charts: they are caution and success hues, which never fill a button. `theme-book audit` of the saved file
gives the same verdict._

What the moods do not read:

- **`--generator` has no effect.** The palette is the seeds; no ramp is generated from them.
- **`--standard wcag-aaa` and `--standard apca` set the standard the theme is audited against, not its colors.** The CSS header records the verdict (`audit=fail`), and `--audit` also prints the report and exits 1. The rules solve for
  WCAG AA, so expect failures: Listing 1's palette fails 10 pairs under `wcag-aaa` and 7 under `apca`.
- **`suggest` refuses `--mood corporate|freak`** (exit `3`): these moods build a whole theme, so they belong to
  `theme`.
- **An extension (`--book`) sees only the `seeds` and `palette` helper scopes**, and `dark` does not extend
  `light`. An extension that refers to `neutrals` or another pool scope exits `3` under these moods.

The two moods differ in how they treat the palette's colors:

| Mood | Accents in dark | Secondary and accent | Character |
| --- | --- | --- | --- |
| `corporate` | lifted together by the fitted average move | soft tints of the palette | quiet, one accent doing the work |
| `freak` | unchanged (Solarized's move), unless one must be lifted to clear the dark page | the palette's own colors, flat and the same in both modes; a role left with no non-status palette color that can carry text becomes a tint | loud, every color on show |

_Table 1. The two derived moods. Both share the base ramp, the fixed status red and the chart rules. In both, the
primary is moved to the nearest lightness that holds its text and clears the page, so it can differ from its seed
(Listing 2: coral `#e88e8d` becomes `#c97272`)._

### Build from a dark base

`--polarity dark` makes dark the base polarity ([ADR 0002](../../adr/0002-either-polarity-can-be-the-base.md)): the dark mode is solved from the seeds, and the light mode is derived from it. Give it a dark theme's own colors. Light stays the default, and a light-based theme is unchanged by the flag's existence.

```bash
theme-book theme --seed "#e88e8d" --seed "#79cce2" --seed "#d1a45f" --seed "#60bd90" \
  --seed "#cfa0e8" --seed "#292c2f" --preset shadcn --mood corporate --polarity dark --audit --hex --human
```

_Listing 3. Listing 1's palette, Owl Coral's, built from a dark base._

```text
/* theme-book theme --seed "#e88e8d" ... --preset shadcn --mood corporate --generator oklch --standard wcag-aa --polarity dark --hex */
/* theme-book v0.6.0 · design-book v0.26.0+main.2d80b33 · audit=pass (wcag-aa) */
:root {
  --background: #f1f2f3;
  --foreground: #292e34;
  --primary: #c05c5d;
  ...
.dark {
  --background: #292c2f;
  --foreground: #d0d5d9;
  --primary: #e88e8d;
  ...
Contrast Audit [PASS] (wcag-aa): 36 passed, 0 failed, 0 unverified, 6 advisory
```

_Listing 4. Observed output of Listing 3, abridged to the page, ink and primary of each mode. The dark page is the charcoal seed and the dark primary the coral seed itself; the light primary is the coral moved, and the light page is derived. The first line is the replay command, which carries `--polarity dark`._

From a dark base, the derived moods run each move the other way:

| Part | From a dark base |
| --- | --- |
| Dark accents | The seeds, each at the nearest lightness that clears the dark pages' floor |
| Light accents | The dark accent moved by the mood's setting run backwards, light L = (1 − b)(L − s) + b · 0.58 and light C = C / k, hue kept; then darkened, never lightened, until it clears 3:1 on the light pages (4.5:1 for text it carries) |
| Light page | OKLCH L 0.96, the dark ink's hue at 0.2 times its chroma; the card, sidebar, muted and border step from it as they do from a light page |
| Charts | Dark's bars are the accents, or steps of the primary's hue; light's are dark's moved backwards, spread over the lightnesses that clear the light pages and only ever darkened |
| Unchanged | The rules for the fixed status red (its value can differ, since it stands apart from a different light primary), the soft tints and flat fills of secondary and accent, the inks, and the rule that contrast is a floor in each mode |

_Table 2. What a dark base changes in `corporate` and `freak`. The classic moods (`neutral` and the rest) build both modes from the seeds anyway; from a dark base their `light` scope extends `dark` instead of the other way, and their colors do not change._

`corporate`'s dark-to-light setting and the light page are the measured baseline from [Each move fitted on its own](#each-move-fitted-on-its-own), and they claim no more than it measured; `freak`'s setting run backwards (no move) was not measured. Held out on the 15 survey pairs, shipped `corporate` run toward light scores 0.123 (Table 7), as well as any setting fitted for that move (0.125 to 0.127, Table 6). The light page lands within 0.024 to 0.039 of the designers' pages, held out (Table 9); its lightness is the claim, not its tint, since a grey page fits as well. None of the pairs is known to have been designed dark first, so this does not show that a dark-based theme matches themes designed dark first. Every dark-based build of the seven pairs passes WCAG AA in both modes, and the [scoreboard](scoreboard.svg) shows them in its third section, where derived light themes that pass contrast but read wrong would show.

## How a palette becomes a theme

theme-book reads the palette by role and computes each color. Most colors in the book record an origin: a light
color its seed (text on a fill, and the base ramp, name the base seed), a dark accent its light version;
destructive names none. The values themselves are computed in TypeScript and stored fixed, so a record is an
origin, not a live dependency. The diagram below is drawn from
the book theme-book built for Listing 1 (`bun scripts/benchmark/sankey.ts`), not by hand: seed-to-light flows
follow those records; a dark color flows from the light role it derives from (the accents, destructive and the charts;
the rings, from light primary), and otherwise from its own seed (the surfaces, text and borders).

```mermaid
---
config:
  sankey:
    linkColor: gradient
---
sankey-beta

fixed status red,light destructive,1
light charts,dark charts,5
light destructive,dark destructive,1
light primary,dark lines,2
light primary,dark primary,2
light secondary and accent,dark secondary and accent,3
seed blue,light charts,1
seed blue,light secondary and accent,1
seed charcoal,dark lines,3
seed charcoal,dark secondary and accent,1
seed charcoal,dark surfaces,4
seed charcoal,dark text,10
seed charcoal,light lines,3
seed charcoal,light secondary and accent,1
seed charcoal,light surfaces,4
seed charcoal,light text,10
seed coral,light charts,1
seed coral,light lines,2
seed coral,light primary,2
seed green,light charts,1
seed ochre,light charts,1
seed violet,light charts,1
seed violet,light secondary and accent,2
```

_Figure 1. Where Owl Coral's colors come from. The charcoal seed is the base ramp (surfaces, text, lines) in both
modes; coral is the primary; each chart is one seed; destructive is the fixed status red, from no seed; dark
accents, destructive and charts derive from their light versions, and the dark rings from light primary._

The rules, in OKLCH:

| Rule | What it does | Evidence |
| --- | --- | --- |
| **The palette is read by role** | the first colored seed is primary, whatever its lightness; a near-grey seed, or a later colored seed that is very dark or very pale (OKLCH L ≤ 0.25 or ≥ 0.93), is base material: the palest tints the light page, the darkest sets the ink; any other colored seed is an accent | |
| **The base is one ramp** | the dark page takes the light theme's ink hue, at L about 0.24 (never black); each mode's text comes from the other end | the dark page's hue sits within 1.4–16.4° of the light ink's in six of the seven famous themes (Table 4) |
| **Accents move together** | dark L = (1 − b)(L + s) + b · 0.76, dark C = k · C, hue kept: `corporate` uses s 0.12, b 0.6, k 0.85; `freak` uses 0, 0, 1 | Table 4 |
| **Contrast is a floor in each mode** | after the move, a dark accent is lifted further until it clears 3:1 (4.5:1 for text it carries); never pushed the other way | |
| **Red is fixed** | destructive is one red, not the palette's; it holds white text (shadcn draws white on it), stands apart from a red primary, and in dark is set so that shadcn's 60% over the page lands as near light's red as sRGB allows (see Limits) | |
| **Status hues stay off actions** | secondary and accent take the next palette colors that are not red, yellow or green; a role left without one is a tint of the primary, so with a red, yellow or green primary it carries that hue; the primary itself may be any hue, so a red brand stays red | |
| **Charts run light to dark** | three or more accents are the charts; fewer, steps of the primary's hue. Every bar clears 3:1 on the pages of its mode, and bars floored to one lightness are spaced apart. A palette with no hue gets stock shadcn's greys, the same in both modes, audited as advisory | |

_Table 3. The rules of the derived moods, as built in [`src/derived.ts`](../../../src/derived.ts)._

## How the rules were derived

Seven famous themes publish both a light and a dark side: Solarized, Gruvbox, Tokyo Night, One, Catppuccin,
Rosé Pine and GitHub. Their palettes, checked against each project's own source, are in
[`scripts/benchmark/famous-themes.ts`](../../../scripts/benchmark/famous-themes.ts) with the source of each.
For each theme, the script below pairs the primary and five accents by position and fits dark lightness
against light lightness (least squares). Chroma × is mean dark chroma over mean light chroma; hue drift is the
mean hue change of an accent; the last column is the base-ramp rule, the dark page's hue against the light ink's.

| Theme | Slope | Offset | R² | Mean lift | Chroma × | Hue drift | Dark page vs light ink hue |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Solarized | 1.00 | +0.00 | 1.00 | +0.00 | 1.00 | 0° | 2.1° |
| Gruvbox | 0.97 | +0.23 | 1.00 | +0.22 | 1.08 | 18° | no hue |
| Tokyo | −0.81 | +1.23 | 0.87 | +0.19 | 0.83 | 3° | 16.4° |
| One | 0.57 | +0.39 | 0.24 | +0.13 | 0.73 | 17° | 10.2° |
| Catppuccin | 0.97 | +0.24 | 0.90 | +0.22 | 0.55 | 11° | 4.6° |
| Rosé Pine | 1.22 | −0.02 | 0.81 | +0.12 | 0.95 | 2° | 1.4° |
| GitHub | 0.23 | +0.55 | 0.01 | +0.12 | 1.04 | 3° | 4.3° |

_Table 4. Observed output of `bun scripts/benchmark/fit.ts`._

Two laws and a knob read from it. Gruvbox and Catppuccin lift every accent by one amount (slope near 1, lift
+0.22); that is `s`. Tokyo and GitHub pull their accents into one band whatever their light lightness (slope
negative or near 0); that is `b`. Chroma × runs from 0.55 (Catppuccin, pastel) to 1.08; that is `k`. Solarized
shares its accents outright. Gruvbox's dark page, `#282828`, has no hue, so the base-ramp hue rule says nothing
about it; it has the largest hue drift, because it pulls every hue toward amber, a lever not built (see Limits).

Scored against the official accents (mean OKLab distance, lower is better; under 0.02 is indistinguishable):

| Method | Light → dark | Dark → light |
| --- | --- | --- |
| theme-book `corporate` (s 0.12, b 0.6, k 0.85) | **0.080** | **0.066** |
| Material-style tones (CIELAB L* 40 / 80, not HCT) | 0.124 | 0.114 |
| HSL lightness inversion | 0.151 | 0.175 |
| Sharing the accents unchanged | 0.152 | 0.152 |
| OKLCH lightness inversion | 0.319 | 0.324 |

_Table 5. Observed output of `bun scripts/benchmark/score.ts`. Flipping lightness suits the page and the
ink, which do swap ends, and is the worst choice for accents, which designers lift a little._

The dark → light column runs the move backwards: L = (1 − b)(L − s) + b · 0.58, C / k. Fitted on six themes
and tested on the seventh, in turn, the formula scores 0.081 (both directions; the last line of the same
command), so (s, b, k) are not memorising the themes they were fitted to. The band lightnesses 0.76 and 0.58
were fitted on all seven and stay fixed in that test, so it is not fully held out. The test suite fails if a change makes either column worse than 0.085 and 0.07,
or worse than the Material-style tones. Those tones are CIELAB lightness, an approximation: Material's own
tonal palettes use HCT, which this benchmark does not implement.

![For each famous theme: its light side, theme-book's dark side generated from it, the official dark side,
and a chart of lightness against hue joining each source color to the official answer and to
theme-book's](scoreboard.svg)

_Figure 2. The scoreboard (`bun scripts/benchmark/scoreboard.ts`). In the fourth chart, solid lines are the
designers' moves and dashed lines theme-book's, from the same source; the interactive
[scoreboard.html](scoreboard.html) toggles between that view, theme-book against the answer, and the
designers' moves alone._

## Each move fitted on its own

[ADR 0002](../../adr/0002-either-polarity-can-be-the-base.md) lets either polarity be the base, with rules of its own for each move, so the dark-to-light accent move and the dark-to-light page rule were fitted separately from the light-to-dark ones (flyingrobots/theme-book#48). The answer, measured on 2026-11-29: the dark-to-light accent move fits the seven famous pairs about as well as the light-to-dark one, but its own settings do not hold up better out of sample than one setting shared by both moves, so the seven pairs cannot justify separate settings; the light page's lightness is settled, its hue and chroma are not. The command below prints every number in this section, and `test/fit-directions.test.ts` fails if the output or the tables here drift from it.

```bash
bun scripts/benchmark/score.ts --per-direction
```

_Listing 5. The per-direction fit. It takes about seven seconds, and needs only the committed famous pairs and survey data._

### How the fit was scored

Every setting is fitted by grid search on the seven famous pairs and scored three ways, so that no score stands without one the fit did not see. The fitted score is the mean OKLab distance to the designers' own colours over all seven pairs. The leave-one-out score fits on six pairs, scores the seventh, and averages over the seven folds. The survey score applies the setting fitted on all seven to 15 designed pairs from the [theme survey](../theme-survey/README.md) that the fit never saw: every Marketplace extension that ships both a light and a dark theme, less the four families already among the seven (GitHub, Tokyo Night, Catppuccin, Gruvbox) and two whose light and dark themes are different themes (Bearded Theme, Doki Theme). A survey mark is a syntax colour paired by role (keyword, string, function and so on) where both modes give it a hue, 107 in all. The folds column gives the range of each setting across the seven folds: a wide range means the pairs do not pin that setting down.

Scoring each fit three ways keeps an in-sample number from passing for evidence on its own.

### The accent move

Table 6 fits the accent move four ways for each move: on its own with the band at today's lightness (0.76 toward dark, 0.58 toward light), on its own with the band fitted too, shared by both moves, and with the other move's own settings.

| Move | Fit | s | b | k | band | Fitted on seven | Leave-one-out | Survey pairs | Folds: s, b, k, band |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Light to dark | own, band fixed | 0.14 | 0.40 | 0.95 | 0.76 | 0.079 | 0.095 | 0.115 | 0.04–0.16, 0.30–0.80, 0.85–1.10, 0.76 |
| Light to dark | own, band fitted | 0.02 | 0.40 | 0.95 | 0.94 | 0.079 | 0.097 | 0.115 | 0.00–0.06, 0.30–0.90, 0.85–1.15, 0.74–0.96 |
| Light to dark | shared by both moves, band fixed | 0.14 | 0.60 | 0.80 | 0.76 | 0.081 | 0.087 | 0.108 | 0.10–0.16, 0.50–0.80, 0.80–0.90, 0.76 |
| Light to dark | the other move's own, band fixed | 0.14 | 0.70 | 0.80 | 0.76 | 0.082 | 0.085 | 0.107 | 0.08–0.18, 0.60–0.90, 0.75–0.85, 0.76 |
| Dark to light | own, band fixed | 0.14 | 0.70 | 0.80 | 0.58 | 0.065 | 0.076 | 0.126 | 0.08–0.18, 0.60–0.90, 0.75–0.85, 0.58 |
| Dark to light | own, band fitted | 0.10 | 0.70 | 0.75 | 0.56 | 0.065 | 0.076 | 0.127 | 0.00–0.10, 0.60–0.90, 0.75–0.85, 0.48–0.58 |
| Dark to light | shared by both moves, band fixed | 0.14 | 0.60 | 0.80 | 0.58 | 0.065 | 0.074 | 0.125 | 0.10–0.16, 0.50–0.80, 0.80–0.90, 0.58 |
| Dark to light | the other move's own, band fixed | 0.14 | 0.40 | 0.95 | 0.58 | 0.073 | 0.082 | 0.125 | 0.04–0.16, 0.30–0.80, 0.85–1.10, 0.58 |

_Table 6. The accent move, observed output of Listing 5. Toward light, the move's own settings (0.14, 0.70, 0.80) score 0.076 held out and 0.126 on the survey; one setting shared by both moves scores 0.074 and 0.125, and the light-to-dark move's own settings 0.082 and 0.125. Separate settings buy nothing out of sample._

| Move | Method | Seven famous pairs | Survey pairs |
| --- | --- | --- | --- |
| Light to dark | share the accents unchanged | 0.152 | 0.180 |
| Light to dark | shipped `corporate` (0.12, 0.60, 0.85), set from all seven earlier | 0.080 | 0.109 |
| Dark to light | share the accents unchanged | 0.152 | 0.180 |
| Dark to light | shipped `corporate` (0.12, 0.60, 0.85), set from all seven earlier | 0.066 | 0.123 |

_Table 7. References with nothing fitted here, observed output of Listing 5. Shipped `corporate` was set by hand from fits on all seven pairs, so its score on them is in-sample; its survey score is held out, and toward light (0.123) it is at least as good as any setting fitted in Table 6._

What Table 6 and Table 7 show:

| Finding | Evidence |
| --- | --- |
| The dark-to-light move fits the seven pairs closely, and holds up when one is left out | fitted 0.065, leave-one-out 0.076 (Table 6) |
| Its own settings are no better out of sample than shared ones | leave-one-out 0.076 own against 0.074 shared; survey 0.126 against 0.125, and 0.123 for shipped `corporate` |
| The same holds toward dark | leave-one-out 0.095 own against 0.087 shared and 0.085 with the dark-to-light settings; survey 0.115 against 0.108 |
| The seven pairs do not pin the settings down | across the folds, b runs 0.60 to 0.90 toward light and 0.30 to 0.80 toward dark |
| Fitting the band adds nothing | it trades against s: toward dark, band 0.94 with s 0.02 fits exactly as well as band 0.76 with s 0.14 (0.079), and holds out slightly worse (0.097 against 0.095) |
| Syntax colours move less like the famous accents than the famous accents move like each other | every setting scores 0.107 to 0.127 on the survey against 0.065 to 0.082 fitted, though all stay well ahead of sharing the accents unchanged (0.180) |

_Table 8. What the accent fit shows. ADR 0002 found the best settings far apart and the scores close; held out, the two sets of settings are one rule fitted twice on too few pairs._

The accent move is therefore one rule as far as this evidence reaches, and the dark-to-light settings should be shipped `corporate`'s, run backwards toward the band at 0.58.

### The page

Table 9 fits the page in the derived mode from the base mode: a fixed lightness l, the hue of the base mode's ink (the candidate rule from ADR 0002) or of its page, and kc times that colour's chroma.

| Move | Hue and chroma from | l | kc | Fitted on seven | Leave-one-out | Survey pairs | Folds: l, kc |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Light to dark | the other mode's ink | 0.24 | 0.20 | 0.039 | 0.057 | 0.044 | 0.23–0.26, 0.20–0.70 |
| Light to dark | the other mode's page | 0.24 | 0.00 | 0.044 | 0.052 | 0.046 | 0.23–0.26, 0.00–0.10 |
| Dark to light | the other mode's ink | 0.96 | 0.20 | 0.029 | 0.039 | 0.027 | 0.96–0.98, 0.00–1.10 |
| Dark to light | the other mode's page | 0.97 | 0.00 | 0.030 | 0.033 | 0.024 | 0.96–0.97, 0.00 |

_Table 9. The page, observed output of Listing 5. Toward light, the page lands at OKLCH L 0.96 to 0.98 in every fold and within 0.024 to 0.039 of the designers' pages, held out; the tint barely matters: kc 0 on the base page's colour, which is a grey page, does at least as well as the dark ink's hue (0.033 against 0.039 held out, 0.024 against 0.027 on the survey)._

| Move | Seven famous pairs | Survey pairs |
| --- | --- | --- |
| Light to dark | 0.227 | 0.240 |
| Dark to light | 0.211 | 0.231 |

_Table 10. The page reference with nothing fitted, observed output of Listing 5: flipping the base page's lightness lands 0.21 to 0.24 away, so the page does not mirror; it sits at a fixed lightness near each end._

The page's lightness is the rule's whole content: L 0.24 toward dark, the value `src/derived.ts` already ships, and L 0.96 toward light. Its chroma comes out small either way (on the seven pairs, 0.2 times the dark ink's chroma is 0.002 to 0.012), and neither the seven pairs nor the fifteen survey pairs tell a tint of the dark ink's hue from grey.

### What the evidence does not show

The fit answers what the seven pairs and the survey can answer, and no more. None of the pairs is known to have been designed dark first, so a good dark-to-light fit here does not show that dark-first themes follow these rules; that needs a set of themes known to be designed dark first, fitted on its own. The survey's marks are syntax colours, not interface accents, so its scores test the rule on a neighbouring kind of colour. The famous pairs give only the page and the ink, so the page rule says nothing about cards, sidebars or edges. And the grid steps (0.02 in s, 0.1 in b, 0.05 in k) bound how finely any setting is known.

For flyingrobots/theme-book#50, this means: `lightOf` uses `corporate`'s settings (s 0.12, b 0.6, k 0.85) run backwards toward `BAND_L_LIGHT` (0.58), named as a measured baseline; the dark-to-light page takes L 0.96 with the dark ink's hue at 0.2 times its chroma, the candidate rule; and the documentation claims the page's lightness and the accent scores above, not that a dark base matches dark-first themes.

## Limits

- **Two levers are measured but not built.** A *signature* (one deliberate rule break, like Solarized's teal
  page, honored while everything else bends around it) and *gravity* (every hue pulled toward one anchor, as
  Gruvbox pulls toward amber) explain most of the remaining distance in Table 5.
- **shadcn's dark destructive is drawn at 60% over the page.** The dark token is set as bright as sRGB allows,
  so the red reads as red; it is still deeper than light's, which only a component change could fix.
- **A palette with no hue keeps stock shadcn's chart greys**, one set for both modes, which cannot clear 3:1 on
  both pages for every bar. Those bars are advisory: the theme's header says `charts advisory`, and
  `theme-book audit --charts-advisory` reproduces that verdict. Every other palette's bars are required.
