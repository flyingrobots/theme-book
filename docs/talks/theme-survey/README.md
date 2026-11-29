# Fifty Rooms: the theme-survey talk

An interactive slide deck presenting the [theme survey](../../topics/theme-survey/README.md): the 50 most-installed light and 50 most-installed dark VS Code themes, each mode measured as a closed system. Built with the `slide-deck` skill: D3 v7 charts with hover tips, GSAP animation, one self-contained HTML file that works offline.

Open `theme-survey.html` in a browser. Press `s` for each slide's notes, `?` for keys.

## Files

| File | What it is |
| --- | --- |
| `slides.html` | The slides. Numbers in `data-n` spans are filled from the data at load. |
| `charts.js` | Every chart and interactive: one function per `data-viz`, drawn when its slide starts. |
| `deck.css` | Deck-specific styles. UI colours come from theme tokens only; theme colours shown as data come from the data. |
| `notes.ts` | The notes panel, keyed by slide label. |
| `extract.ts` | Builds `deck-data.json` from the survey's committed selection and the Marketplace packages it pinned. |
| `deck-data.json` | Per theme: workbench colours, every token of the sample in the theme's colours, WCAG and APCA contrast, colour-vision simulations; the medians; the colour-distance trees. |
| `qr.svg` | The QR code on the Explore slide, generated with `qrcode` 1.5.4, painted with theme tokens at build. |
| `build.ts` | Assembles the deck into the skill's template and builds `theme-survey.html`. |

## Two cuts from one file

`theme-survey.html` is the full companion deck, for reading and exploring: 41 slides in four parts.
`theme-survey.html?live` is the cut for a talk: the ten slides marked `data-live` in `slides.html`,
from the median theme to a worked repair of one theme, ending on the rubric and a QR code to the
full deck. Both read the same data and charts.

## Rebuild

```bash
bun docs/talks/theme-survey/extract.ts --cache <dir with the survey's .vsix files>   # only when the data changes
bun docs/talks/theme-survey/build.ts                                                 # needs the slide-deck skill
```

`extract.ts` needs the packages `scripts/benchmark/survey/capture.ts --cache <dir>` downloaded, `unzip` on `PATH`, and the network once, for publish dates.

## Sources

- The data: `scripts/benchmark/survey/data/vscode.json` (Visual Studio Marketplace snapshot of 2026-11-29) and the packages it names.
- Piepenbrock, Mayr, Mund and Buchner (2013), [Positive display polarity is advantageous for both younger and older adults](https://www.tandfonline.com/doi/abs/10.1080/00140139.2013.790485), Ergonomics 56(7).
- Piepenbrock, Mayr and Buchner (2014), [Positive display polarity is particularly advantageous for small character sizes](https://journals.sagepub.com/doi/abs/10.1177/0018720813515509), Human Factors.
- Machado, Oliveira and Fernandes (2009), colour-vision-deficiency simulation, as implemented by [culori](https://culorijs.org/api/#filterDeficiencyDeuter).
- APCA as implemented by theme-book's audit (`apcaContrastExact`).
- VS Code 1.148.0 (`microsoft/vscode`, tag `1.148.0`): the built-in themes in [`vscode-defaults/`](vscode-defaults/README.md), and the registry defaults for colours a theme leaves unset (`editorLineNumber.foreground` in `src/vs/editor/common/core/editorColorRegistry.ts`; `editorError.foreground` and `editorWarning.foreground` in `src/vs/platform/theme/common/colors/editorColors.ts`).
- The C/C++ Extension Pack's manifest (`ms-vscode.cpptools-extension-pack` 1.5.1), whose `extensionPack` lists `ms-vscode.cpptools-themes`: the reason that theme is marked bundled.
- Chart forms adapted from Observable's D3 gallery: tree of life, chord diagram, zoomable sunburst, brushable scatterplot, beeswarm, parallel coordinates; *Methods of Comparison, Compared* for the paired comparison.

## Not verified

- Whether room lighting changes the polarity result: the cited studies did not vary it. The deck says so on the slide.
- The sample is 20 lines of TypeScript tokenized by hand into TextMate scopes under `source.ts`; real tokenization adds meta scopes that some themes target.
- Only `tokenColors` are read; 26 of 100 themes also define `semanticTokenColors`, which VS Code applies when a language server provides semantic tokens, and 13 enable semantic highlighting without defining any, so VS Code maps semantic tokens onto their TextMate scopes. The deck compares palettes on a controlled sample; a live editor can colour some tokens differently.
- Installs are per extension. They measure an extension's reach, not which of its themes people use, and 6 themes arrive with a language tool or pack. The deck counts each extension once wherever it sums installs.

## Notices

GSAP 3.15.1 (GreenSock standard no-charge licence), D3 7.9.2 (ISC), Pele 1.13.0 (MIT) and the Geist fonts (SIL Open Font License) are inlined by the skill's build.
