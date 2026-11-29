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
