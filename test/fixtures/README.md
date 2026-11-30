# Fixtures

`shadcn-stock-index.css` is the `src/index.css` written by `shadcn init -t vite -b radix -p nova` with shadcn CLI 4.23.0, unedited. It is the oracle for the `shadcn` preset's token set (`test/shadcn-stock.test.ts`). Replace it only with a fresh CLI capture.

`preset-rules.json` records each preset's rules version and the fingerprint of its rules (`presetRulesFingerprint` in `src/books.ts`). The fingerprint test fails when a rule, a helper scope, an extra or the pool generation changes. When that happens, bump the preset's `PRESET_RULES_VERSION` and re-record it:

```bash
bun -e 'import { PRESET_RULES_VERSION, presetRulesFingerprint } from "./src/books"; const o = {}; for (const p of ["shadcn", "semantic", "slide-deck"]) o[p] = { version: PRESET_RULES_VERSION[p], fingerprint: presetRulesFingerprint(p) }; await Bun.write("test/fixtures/preset-rules.json", JSON.stringify(o, null, 2) + "\n")'
```

`human-0.5.0/errors/` holds what theme-book 0.5.0 (commit `f8ffd31`) wrote on stderr, and on stdout when it wrote anything, for each case in `cases.json`: the oracle `test/human-errors.test.ts` holds `--human` to on its error paths. `status-0.5.0.json` records 0.5.0's exit statuses for reference; the tests expect this release's. Each case ran in a fresh temporary working directory with relative paths, and that directory is written `<cwd>`. Re-capture from a 0.5.0 checkout, never by hand:

```bash
git worktree add --detach ../theme-book-0.5.0 f8ffd31
(cd ../theme-book-0.5.0 && bun install)
bun scripts/capture-human-0.5.0-errors.ts ../theme-book-0.5.0
```

`famous-themes/` pins every build the famous-theme scoreboard draws (`docs/topics/derived-moods/scoreboard.svg`): for each of the seven pairs in `scripts/benchmark/famous-themes.ts` and each side given as input, every token of both modes as theme-book emits it (hex and OKLCH) and the audit's status. `test/famous-themes.test.ts` rebuilds each and compares it byte for byte, and also regenerates the scoreboard's six files against the committed ones. A failure there means a change moved a scoreboard colour. If the move is intended, commit the change, then recapture and review the diff in the pull request:

```bash
bun scripts/benchmark/capture-famous-goldens.ts
bun scripts/benchmark/scoreboard.ts
```

The capture script refuses uncommitted changes under `src/` or `scripts/`, so a golden never pins code that no commit holds. The dark-side goldens are today's light-based builds from the dark side's colours; builds from a dark base have goldens of their own in `famous-themes-dark-base/` (flyingrobots/theme-book#50), compared by `test/famous-themes-dark-base.test.ts` and written by the same capture script.

`light-json-main/` holds two light-based `--format json` themes (`corporate` and `neutral`, seeds `#0f766e` and `#c2410c`, generator `oklch`) rendered by `main` at `818df11`, before `--polarity` existed. `test/polarity-dark.test.ts` holds a light-based build to them byte for byte, except that numbers with more than 10 decimals (the audit's raw ratios, whose last digit differs between platforms) are compared at 10, so adding a dark base changes nothing a light-based JSON reader sees. Recapture only from a checkout of that commit, never by hand, and only if a later change moves light-based output on purpose.

`per-direction-fit.md` pins the per-direction fit's report (flyingrobots/theme-book#48): the accent move and the page rule fitted on the seven famous pairs for each direction on its own, each fitted score beside its leave-one-out score, and every setting scored on the theme survey's held-out pairs. `test/fit-directions.test.ts` regenerates it and compares it byte for byte, and checks that the derived-moods page quotes every table row. If a change to `src/derived.ts`, the famous pairs or the survey data moves it on purpose, regenerate it, read the diff, and update the page's tables to match:

```bash
bun scripts/benchmark/score.ts --per-direction > test/fixtures/per-direction-fit.md
```
