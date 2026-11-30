---
title: Either polarity can be the base of a theme
summary: theme-book builds a theme from whichever polarity its colours describe, dark as well as light, with rules of its own for each direction, fitted and measured on their own, and contrast still a floor in each mode.
type: decision
audience: maintainers of theme-book, and agents that build or remap themes that were designed dark first
visibility: public
status: accepted
authors: [James Ross, Claude Opus 5.5]
created: 2026-11-28T17:38:57-08:00
related: [0001-map-any-stylesheet-onto-theme-book-roles.md, ../../GLOSSARY.md, ../topics/derived-moods/README.md]
---

# Either polarity can be the base of a theme

theme-book will build a theme from either polarity. A run names its base polarity, light or dark, with `--polarity`, and theme-book solves the base mode from the seeds and derives the other one with the rules for that direction. The two directions have rules of their own: nothing makes the light-to-dark rules reversible, and when each direction is fitted on its own the best settings differ. Light stays the default, so every existing run is unchanged. This is decided because many themes are designed dark first (Owl Coral's dark mode is ef-owl's), and theme-book can today only treat light as the base, which rebuilds such a theme backwards.

> [!NOTE]
> Agent-written on 2026-11-28 from the owner's request in conversation, and accepted by the owner the same day on one condition: the vocabulary is normalized in [GLOSSARY.md](../../GLOSSARY.md), so the concept drafted as a "source mode" with `--source` is the base polarity, given with `--polarity`, the flag `suggest` already uses for the same idea. A source is an input file.

## Context

Every theme theme-book builds today starts from light, in each of the two engines that build themes. Table 1 shows where the direction is fixed in the code.

| Where | Direction today |
| --- | --- |
| Classic moods (`neutral`, `muted`, `vivid`, `editorial`, `high-contrast`), `src/books.ts:516` | The `dark` scope `extends: "light"`: dark is light's rules solved again against dark surfaces, so light is always the base |
| Derived moods (`corporate`, `freak`), `darkOf` in `src/derived.ts:137` | Each dark accent is moved from its light version, then lifted until it clears the dark page's contrast floor; there is no `lightOf` |
| `accentMove` in `src/derived.ts:130` | Already runs either way (`toDark = false` moves toward `BAND_L_LIGHT`, 0.58, instead of `BAND_L`, 0.76), but only the benchmark calls it in reverse |
| `suggest` | Already polarity-aware: `--polarity light` or `dark` picks the surface it works against |

_Table 1. Where theme-book fixes the direction of a theme. Only `suggest`, and the benchmark's use of `accentMove`, work from either side today._

A dark-first theme, or a stylesheet that holds only a dark mode, therefore cannot be the base of a theme-book theme: the engine can only invent a light palette and derive the dark from it.

## Decision

A theme names its base polarity, and theme-book derives the other mode from the base mode. Figure 1 shows the two directions.

```mermaid
flowchart LR
  seeds[seeds or palette] --> src{base polarity}
  src -- light, the default --> L[solve light] --> D1[derive dark]
  src -- dark --> D[solve dark] --> L1[derive light]
```

_Figure 1. The base polarity decides which mode is solved from the seeds and which is derived. Both paths end with both modes, each checked against its own contrast floor._

Table 2 says what changes in each part of the engine.

| Part | Light base (today, the default) | Dark base (new) |
| --- | --- | --- |
| The command | `theme-book theme --seed …` | `theme-book theme --seed … --polarity dark` |
| Classic moods | The `dark` scope extends `light` | The `light` scope extends `dark`: light is dark's rules solved again against light surfaces |
| Derived moods' accents | `darkOf`: one move for the whole palette toward `BAND_L`, with the light-to-dark settings, then lifted until it clears the dark floor | `lightOf`: one move for the whole palette toward `BAND_L_LIGHT`, with the mood's own setting run backwards (shipped `corporate`'s, which flyingrobots/theme-book#48 measured held out as well as settings fitted for this move alone), then darkened until it clears the light floor |
| Derived moods' surfaces | The dark page takes the light ink's hue at about OKLCH L 0.24 | A dark-to-light surface rule, fitted on its own; its first candidate is the light page taking the dark ink's hue |
| Contrast | A floor in each mode | A floor in each mode, unchanged |
| The recipe | Writes no `polarity`: a recipe without it reads as light, so a light-based recipe is unchanged | Records `polarity: "dark"`, and its command `--polarity dark`, so a replay builds the same theme |

_Table 2. The engine with either base polarity. Each direction has its own rules, and nothing about contrast changes._

The base polarity is one fact about a theme, recorded in its recipe, and every rule is chosen by it rather than assuming light.

### Why each direction has its own rules

The light-to-dark rules are not assumed to run backwards, because the measurements say the two directions want different settings. The derived moods' accent move was fitted on seven famous light and dark pairs (Solarized, Gruvbox, Tokyo Night, One, Catppuccin, Rosé Pine, GitHub). Table 3 fits the move separately for each direction on the same pairs, scoring the mean OKLab distance from the designers' own accents in the derived mode (lower is better). It was observed on 2026-11-28 with a scratch script over `scripts/benchmark/score.ts`'s `meanDistance` and its parameter grid.

| Fit | s, b, k | All seven | Leave-one-out |
| --- | --- | --- | --- |
| Light to dark, fitted on its own | 0.14, 0.40, 0.95 | 0.079 | 0.095 |
| Dark to light, fitted on its own | 0.14, 0.70, 0.80 | 0.065 | 0.076 |
| Today's `corporate` (0.12, 0.6, 0.85), light to dark | | 0.080 | |
| Today's `corporate`, run dark to light | | 0.066 | |

_Table 3. The accent move fitted for each direction on its own. The best settings differ widely (the pull toward the band is 0.40 one way and 0.70 the other, the chroma factor 0.95 against 0.80), while the scores barely differ, so seven pairs cannot tell one shared rule from two._

Two things follow. The directions are not one rule, so each gets its own settings, and the reverse of today's rules is only a measured baseline for the dark-to-light ones. And the seven pairs cannot settle what dark-first themes do: they are pairs, and the data does not say which mode each designer started from. Whether themes designed dark first follow different rules needs a set of themes known to be designed dark first, fitted on their own. The surface rules are further behind: the base-ramp rule (the dark page takes the light ink's hue at about L 0.24) was fitted in one direction only, and no dark-to-light surface rule has been fitted at all.

Until the dark-to-light rules are fitted and scored on their own, the documentation may say that a dark base is possible, but not that they match the famous themes.

### In the remap pipeline

ADR 0001's pipeline gains the same choice. A role file may hold one mode or both. When it holds one, the work stage derives the missing mode from it, so Owl Coral, whose stylesheet holds both modes but was designed dark first, can be rebuilt from its dark mode with `--polarity dark`. When it holds both and no base polarity is named, the work stage keeps both and derives neither. The token map records which modes the stylesheet had, so `export` writes back only those modes.

A one-mode stylesheet becomes a two-mode theme, and a two-mode stylesheet is never rebuilt from one of its modes unless the run asks for it.

## Considered options

Three shapes were considered. Table 4 compares them.

| Option | For | Against |
| --- | --- | --- |
| Keep light as the only base; build a dark-first theme from an invented light palette | No engine change | Backwards for every dark-first theme; the light palette it invents is not the designer's |
| One set of rules, run backwards for a dark base | One rule set to keep | The fits say the directions want different settings (Table 3); assuming reversibility is unfounded |
| Rules of their own for each direction, starting from the reverse as a baseline and fitted on their own (chosen) | Follows the evidence; leaves room for dark-first themes to follow rules of their own | Two rule sets to fit, test and keep coherent; a theme built one way and rebuilt the other may not round-trip |

_Table 4. The options considered. Only rules of their own for each direction follow what the fits show._

Within each direction the theme-book rule still holds: the whole palette moves by one rule, and contrast is a floor in each mode.

## Consequences

The decision adds a parameter that every theme-building path must honour, and a measurement the documentation waits on. `theme` gains `--polarity light|dark`, defaulting to `light`; a dark-based recipe records `polarity: "dark"`, and a recipe without it reads as light. Classic presets gain the reversed scope order, `src/derived.ts` gains `lightOf` with dark-to-light settings and a dark-to-light surface rule, and the benchmark fits and scores each direction on its own, surfaces included. A theme built from one base and rebuilt from the other is not promised to round-trip. Every test that pins a light-based theme stays green, because light remains the default. The derived-moods reference and the skill make claims about a dark base only after the dark-to-light rules are fitted and scored.

The open questions this decision leaves for the issues that implement it:

- The dark-to-light settings and surface rule, and whether themes designed dark first need a dataset of their own to fit them.

Once accepted, `--polarity` on `theme`, `lightOf`, the reversed classic scopes and the per-direction benchmark join ADR 0001's work in one Taskalisk task graph.
