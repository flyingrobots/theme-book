# The theme model

The theme model is the set of rules theme-book builds and checks every theme by: its roles, the class of each role, how each class moves between light and dark, and the floors, hierarchy and distinctness a theme must keep. This page declares it. Each rule names its evidence and whether theme-book follows it today or plans to. The words are defined in [`GLOSSARY.md`](../../../GLOSSARY.md); the evidence is the [theme survey](../theme-survey/README.md).

[ADR 0003](../../adr/0003-declare-the-theme-model-and-evaluate-it-in-design-book.md) makes this declaration the single source: a versioned file that theme-book compiles into design-book rules and that the audit checks against. Until that lands, this page is the declaration, and the code follows it where the status column says "today".

## Role classes

Every role does one kind of job. The class decides how the role's colour moves between modes and what it must contrast with.

| Class | Roles | Its job |
| --- | --- | --- |
| Surface | `tb.page`, `tb.raised`, `tb.overlay`, `tb.subtle`, `tb.highlight`, `tb.action.quiet`, `tb.side`, `tb.side.highlight` | A colour that ink sits on |
| Ink | `tb.page.ink`, `tb.raised.ink`, `tb.overlay.ink`, `tb.highlight.ink`, `tb.action.quiet.ink`, `tb.side.ink`, `tb.side.highlight.ink` | Text on a surface |
| Muted ink | `tb.subtle.ink` | Secondary text: quieter than ink, still readable |
| Fill | `tb.action`, `tb.danger`, `tb.side.action` | A solid colour that carries meaning: the brand action, the destructive action |
| Fill ink | `tb.action.ink`, `tb.danger.ink`, `tb.side.action.ink` | Text on a fill |
| Edge | `tb.edge`, `tb.edge.field`, `tb.side.edge` | Borders and input outlines |
| Focus | `tb.focus`, `tb.side.focus` | The focus ring |
| Mark | `tb.chart.1` to `tb.chart.5` | A coloured shape that must stand out from the page: a chart series |

_Table 1. The role classes. Every `tb.` role of [ADR 0001](../../adr/0001-map-any-stylesheet-onto-theme-book-roles.md), Table 6, belongs to exactly one._

## Moves

A move is how a class's colours change from one mode to the other. Within a class, one move applies to every hue: the palette moves together, as the derived moods already require. Across classes the moves differ, because designers move each kind of colour differently.

| Class | Light to dark | Dark to light | Evidence | Today |
| --- | --- | --- | --- | --- |
| Surface | Takes the dark end of the base ramp | Takes the light end | Radix surfaces drop OKLCH L 0.69 to 0.81 (steps 1 to 3); designer pairs' pages rise 0.71 | Yes |
| Ink | Takes the other end of the ramp from its surface | The same | Radix high-contrast text rises 0.58 (step 12); designer pairs' text falls 0.48 | Yes |
| Muted ink | Moves less than ink, staying mid-tone | The same | Radix low-contrast text rises 0.26 (step 11); designer pairs' comments rise 0.12 | Yes, re-solved against the floor |
| Fill | **Keeps its colour** unless it fails the other mode's floor, then moves only as far as the floor needs | The same | Radix solid fills are identical in both modes in 25 of 25 scales (step 9); designer pairs' error red moves 0.01 | **No:** derived moods move `tb.action` with the accents (`darkOf`) |
| Fill ink | Re-chosen for contrast on its fill | The same | Radix re-chooses the text on step 9 per mode | Yes (`bestContrastWith`) |
| Edge | Moves part of the way surfaces move | The same | Radix borders drop 0.20 to 0.47 (steps 6 to 8) | Yes, re-solved against the floor |
| Focus | Follows its fill | The same | theme-book's derived moods set `tb.focus` to `tb.action` | Yes in the derived moods |
| Mark | One move for the whole class: lighter in dark | One move for the whole class: darker in light | Flexoki's accents rise 0.09 to 0.18 to dark; designer pairs' syntax colours fall 0.15 to 0.33 to light | Yes for charts in the derived moods (`accentMove`); the dark-to-light settings, measured in [Each move fitted on its own](../derived-moods/README.md#each-move-fitted-on-its-own) (#48), ship with #50 |

_Table 2. Moves by class, with the measurements behind them. Lightness is OKLCH L. "Designer pairs" are the 21 extensions in the survey that ship both a light and a dark theme._

## Floors

A floor is the least contrast a pair must have in each mode. The model holds each pair to a floor in **both** WCAG 2 and APCA, because the two disagree across polarity: in the survey, WCAG 2 rates dark themes' weakest accents above light themes' (median 4.93:1 against 2.79:1) while APCA rates them below (Lc 42.4 against 50.0).

| Pair | WCAG 2 | APCA | Today |
| --- | --- | --- | --- |
| Ink on its surface | 4.5:1 | Lc 60 | One measure per run: WCAG under `wcag-aa`, APCA under `apca` |
| Muted ink on the page, and on `tb.subtle` | 4.5:1 | Lc 60 | As above |
| Fill ink on its fill | 4.5:1 | Lc 60 | As above |
| Edge on its surface | 3:1 | Lc 45 | Advisory unless `--strict-borders` |
| Focus on the page | 3:1 | Lc 45 | Required, as a non-text pair |
| Mark on the page | 3:1 | Lc 45 | Required, or advisory with `--charts-advisory` |

_Table 3. Floors per pair, in both measures. Lc 60 and Lc 45 are the audit's defaults; APCA's own guidance sets minimums by font size and weight, which `--standard wcag-aaa` and a stricter APCA level approach._

Today a run passes on one measure and reports the other: under a WCAG standard, a text pair that passes WCAG but falls below APCA's fluent-reading level is listed as a polarity advisory. The model makes both measures floors.

## Hierarchy

A hierarchy is an ordering a theme keeps within one mode. Floors say each colour is readable; hierarchy says the colours read in the right order.

| Rule | Evidence | Today |
| --- | --- | --- |
| H1. Muted ink reads quieter than ink on the same surface | Comments are dimmer than body text in 96% or more of each surveyed set | No |
| H2. An edge reads quieter than the ink beside it | The survey's punctuation louder than code in 7 of 100 themes is the failure this prevents | No |
| H3. Fill ink is the most readable colour available on its fill | Every Radix scale re-chooses it | Yes (`bestContrastWith`) |

_Table 4. Hierarchy rules. Each is an advisory: it is reported, never a reason to fail._

The survey found one ordering the model does not impose: in about half of dark themes an accent outshines body text. That is a designer's choice, so it is reported in a theme's profile, not ruled out.

## Distinctness

Distinctness is how far apart a set of colours must stay to be told apart.

| Rule | Evidence | Today |
| --- | --- | --- |
| D1. Chart marks stay at least OKLab 0.05 apart pairwise, with typical vision and simulated deuteranopia and protanopia | 57 of 100 surveyed themes merge two syntax colours under deuteranopia, against 8 with typical vision | Checked: `theme-book audit` reports it, and requires it with `--strict-distinctness`. Followed only with `theme --cvd-safe`; by default the classic moods' chart colours often break it |
| D2. The destructive fill's hue is reserved: no mark or other fill within 15° of it | 9 of 99 surveyed themes give errors and strings hues within 15°, counting VS Code's default error colour where a theme sets none | No |

_Table 5. Distinctness rules. Colour-vision deficiency is simulated with Machado et al. (2009) at full severity, as culori implements it._

## Near-universal rules

One rule holds in almost every surveyed theme. The model reports a theme that breaks it, and never fails it for that.

| Rule | Evidence | Today |
| --- | --- | --- |
| U1. The page is nearly grey: OKLCH chroma 0.055 or less | 94% or more of each surveyed set | No |

_Table 6. Near-universal rules, reported as advisories._

A pure white page is not one: 19 of 50 light themes and VS Code's default light theme use `#ffffff`, and the reading research the survey cites favours a bright page. Pure black is rare (1 of 50 dark themes) but has no evidence against it either, so the model says nothing about either.

## Profile

A theme's profile is its own measured character in one mode: where its marks sit in lightness, how widely they spread, how far apart their hues are, and whether its marks outshine its ink. The survey showed that a fixed threshold for these fits only 26% to 56% of themes, depending on the set, so the model compares a theme with its own profile, and reports a colour that departs from it, rather than holding every theme to one number. Moving a theme to the other mode keeps the relative parts of its profile: how widely its marks spread in lightness, how far apart their hues are, the order of their lightness, and whether they outshine its ink. Where its marks sit in lightness changes by the mark move, and only by it.

## How the model is evaluated

theme-book builds themes in [design-book](https://www.npmjs.com/package/design-book), where each token stores the rule that chooses it. The classic moods are design-book rules today; the derived moods compute their moves in TypeScript and write the results into the book as fixed values. ADR 0003 decides to compile this whole declaration into design-book rules, with registered functions where design-book has no built-in (a move per class, a floor in both measures, a distinctness check), so that every value is chosen by a declared rule and `book.inspect()` can say which.
