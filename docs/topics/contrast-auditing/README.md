# Contrast auditing

`theme-book audit` reads a theme's tokens, pairs the ones that face each other, and verifies every
pair against a contrast standard — at full floating-point precision, with alpha compositing, and
with explicit reporting of what it could *not* verify.

See the [test plan](test-plan.md) for requirements and evidence.

## What it reads

CSS (`@layer base`, `@supports`, `@media (prefers-color-scheme: dark)`, `:root.dark`, `html.dark`,
classic shadcn bare HSL, post-merge `var()`), `theme-book` JSON, and W3C DTCG JSON.

```bash
theme-book audit path/to/tokens.css
theme-book audit path/to/tokens.css --standard wcag-aaa
theme-book audit path/to/tokens.css --standard apca --strict-borders
```

## Which standard to ask for

**Audit with WCAG for conformance and read the APCA numbers for the truth. Never one alone.**

WCAG 2.x is *polarity-blind*: its ratio is symmetric, so dark-on-light and light-on-dark score
identically. Human vision is not symmetric — light text on a dark background blooms and reads
worse than the arithmetic implies.

> Passing WCAG AAA does not mean a dark theme is readable.

Every report line already prints both numbers. Only the requested standard reaches the exit code.

| `--standard` | Text threshold | Non-text graphic |
| --- | --- | --- |
| `wcag-aa` (default) | 4.5:1 | 3:1 |
| `wcag-aaa` | 7:1 | 3:1 |
| `apca` | Lc 75 | Lc 45 |

APCA `Lc` guidance: 45 is the floor for large or non-body text, 60 the body-text minimum, 75
fluent body reading, 90 preferred for body copy.

## The polarity advisory

When auditing against a WCAG standard, any **required text pair that passes but that APCA rates
below Lc 75** is reported as an advisory:

```text
Polarity advisory (WCAG 2.x scores both directions the same; APCA does not):
[ADVISORY] (dark · text) muted-foreground on muted — passes wcag-aaa at 7.06:1
           but APCA rates it Lc 53.2, below the Lc 75 needed for fluent body reading
```

The advisory **never changes the exit code**. WCAG is the conformance standard; APCA is the
WCAG 3 candidate and has no legal standing yet. Auditing under `--standard apca` raises none,
because APCA is then already the bar.

When one fires, decide deliberately. Raising a dark theme's muted greys to Lc 75 is a visible
change in character, and Lc in the 50s is defensible for secondary or large text. Record the
decision either way.

In JSON output the advisories are the `polarityAdvisories` array.

## Chart distinctness

The audit checks that a theme's chart colours can be told apart, by people with typical colour vision and by people with the two common red-green deficiencies. This is rule D1 of the [theme model](../theme-model/README.md#distinctness): in each mode, every pair of `chart-1` to `chart-5` stays at least OKLab 0.05 apart with typical vision, with simulated deuteranopia and with simulated protanopia. A pair below that floor reads as one colour. The check is advisory by default and required with `--strict-distinctness`.

| Vision | How it is simulated |
| --- | --- |
| Typical | The colours as written, after compositing a translucent chart colour over the page |
| Deuteranopia | Machado et al. (2009) at full severity, as culori's `filterDeficiencyDeuter(1)` computes it, clamped to sRGB and rounded to 8 bits per channel |
| Protanopia | Machado et al. (2009) at full severity, as culori's `filterDeficiencyProt(1)` computes it, clamped to sRGB and rounded to 8 bits per channel |

_Table 2. The three visions the distinctness check measures. The simulation and the 8-bit rounding are the ones the [theme survey](../theme-survey/README.md) used, so the audit finds exactly the pairs the survey counted._

Each mode gets one check per vision. A check names the closest pair and its distance, and lists every pair below the floor. A mode where fewer than two chart colours could be measured still gets its checks when any chart colour went unverified: `closest` is then `null`, and the unverified colours are listed. Tritanopia is not checked: the model does not declare it, and it is far rarer than the red-green deficiencies. A built theme reports it as a measure only (below).

Without `--strict-distinctness` a failed check never changes the status or the exit code, and `--human` prints nothing for it, so the 0.5.0 text is unchanged. With the flag, a failed check fails the audit (exit `1`), a chart colour that could not be verified makes it incomplete (exit `5`), and `--human` prints a `Distinctness` section. By default theme-book's classic moods give every chart colour the same lightness, so many of their themes have chart colours that merge under deuteranopia; that is why the check is not yet required by default. Build with `theme-book theme --cvd-safe` to get [CVD-safe charts](../../../GLOSSARY.md): chart colours spread in lightness as well as hue, chosen so every pair stays at least OKLab 0.05 apart under typical vision, deuteranopia and protanopia, while each still clears WCAG 3:1 and APCA Lc 45 on its page. The corporate and freak moods refuse `--cvd-safe`, because their chart colours are their palette's own, and so does the semantic preset, which has no chart colours.

In JSON output the checks are under `distinctness`. A theme built with `theme-book theme --format json`, or with the library's `buildThemeBook`, also reports each mode's closest distance per vision in `chartDiagnostics.<mode>.distinctness`, measured on the chart values it emits. Those diagnostics add `tritanopia` (culori's `filterDeficiencyTrit(1)`, with the same clamping and rounding) as a measure only: no check, required or advisory, reads it.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | pass — every required check evaluated and passed |
| `1` | fail — one or more required checks failed |
| `2` | error — the command failed and reported a structured error |
| `3` | usage — unknown option, missing argument or malformed input, caught before the bootstrap line |
| `4` | output — stdout, stderr or the receipt could not be written |
| `5` | incomplete — zero failures, but required evidence was unverified |

Exit `5` is not a pass. It means something could not be checked: a color outside the sRGB gamut,
an unresolved or cyclic `var()`, an unknown translucent backdrop, or an unsupported conditional
at-rule. **A color outside sRGB is a real defect** — a browser silently clips it to something
duller and hue-shifted — so treat `5` as work, not noise.

## Known gaps

- **`--fix` does not write.** It reports suggested replacement values and their verified contrast,
  but the file is unchanged; apply them yourself. The root cause is that the CSS parser strips
  comments before scanning, so token positions cannot be mapped back to the source.
- **`--fix` offers nothing for out-of-gamut colors.** They are reported as unverified, with no
  suggested in-gamut equivalent. Gamut-map them with `theme-book eval` and `culori`'s
  `clampChroma`, which preserves hue and lightness and reduces only chroma.
- Border contrast is advisory by default; `--strict-borders` makes it required.
