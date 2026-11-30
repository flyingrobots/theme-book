# Changelog

Notable changes to `theme-book`. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning is [SemVer](https://semver.org/). Pre-1.0: the CLI, library APIs and emitted output
may change between minor versions.

## [Unreleased]

### Fixed

- **The CSS recipe comment names the book extension** (flyingrobots/theme-book#28). A theme built with `--book` now has a comment line, `/* book extension name@version · sha256 … */`, after the tool-version line, so a reader of the CSS can tell which book extension and version made it. `--format json` already carried both in `recipe.book.extension`. A theme without a book extension has no such line.

- **A book extension's name may not hold `/*`, `*/` or a line break** (flyingrobots/theme-book#28, review of #79). The name goes into that CSS comment, so a name such as `x */ body{display:none} /*` would have left live CSS in the output. Loading such a book extension is now refused with a usage error (exit `3`).

- **The recipe records `--book` relative to the working directory** (flyingrobots/theme-book#27). `recipe.command`, and the first line of the CSS that repeats it, recorded the book extension's absolute path, so a recipe replayed only on the machine and checkout that made it. The path is now relative to the working directory the run used, which is how a replay resolves it, so a recipe whose book extension is inside the checkout replays byte for byte from a checkout at any other path; `--book-sha256` still pins the content. A book extension outside the working directory is recorded with `..`, so its recipe replays only where the book extension sits at the same place relative to the working directory. A symlink inside the checkout (`books -> /shared`) is kept as written, not replaced by its target. A name starting with `-` is recorded as `./-…`.

### Added

- **The audit checks chart distinctness, theme model rule D1** (flyingrobots/theme-book#3): in each mode, every pair of `chart-1` to `chart-5` must stay at least OKLab 0.05 apart with typical vision and with deuteranopia and protanopia simulated by Machado et al. (2009) at full severity, as culori computes it, clamped to sRGB and rounded to 8 bits per channel (the theme survey's measure). The report's new `distinctness` field holds one check per mode and vision, naming the closest pair and every pair below the floor. It is advisory by default; `audit --strict-distinctness` requires it, so a failed check exits `1` and an unverified chart colour exits `5` (also when it leaves a mode with fewer than two measurable chart colours; that mode's checks then have `closest: null`), and `--human` then prints a `Distinctness` section (without the flag `--human` prints the 0.5.0 text unchanged). `chartDiagnostics.<mode>.distinctness` gives a built theme's closest distance per vision. Most themes theme-book builds by default fail the check under deuteranopia, which is why it is not yet required by default. The diagnostics also report tritanopia (`filterDeficiencyTrit(1)`, same clamping and rounding) as a measure only; the audit does not check it, because rule D1 does not declare it.
- **CVD-safe charts: `theme --cvd-safe`** (flyingrobots/theme-book#3, `GLOSSARY.md`). For the classic moods it chooses `chart-1` to `chart-5` from candidates spread in lightness as well as hue, keeping the default series' first colour, so that every pair stays at least OKLab 0.05 apart under typical vision, deuteranopia and protanopia, while each colour still clears WCAG 3:1 and APCA Lc 45 on its page. `buildThemeBook` takes it as `cvdSafe`. The recipe records it (`recipe.cvdSafe` and `--cvd-safe` in `recipe.command`), so the theme replays. `--mood corporate` and `--mood freak` refuse it (exit `3`), because their chart colours are their palette's own, and so does `--preset semantic`, which has no chart colours. Without the flag every CSS, w3-tokens and svg build is byte-identical, and no golden, fingerprint or rules version changed. `--format json` output and the audit report gain the additive `distinctness` fields.
- **The benchmark fits each move on its own** (flyingrobots/theme-book#48, ADR 0002): `bun scripts/benchmark/score.ts --per-direction` fits the accent move and the page rule for the light-to-dark and dark-to-light moves separately on the seven famous pairs, prints each fitted score beside its leave-one-out score, and scores every setting on 15 held-out designed pairs from the theme survey. Held out, separate settings for the two moves do no better than one shared setting, so the dark-to-light accent move should run `corporate`'s settings backwards; the light page's lightness fits (OKLCH L 0.96), its hue does not separate from grey. Written up in the derived-moods page. `accentMove` gains an optional `band`; no shipped setting moves.
- **Three file formats for reading other people's stylesheets** (flyingrobots/theme-book#44, ADR 0001): `theme-book.dialect`, `theme-book.token-map` and `theme-book.role-file`, each a JSON Schema at `1.0.0` under `schemas/` with a valid example under `schemas/examples/`, described field by field in `docs/topics/stylesheet-formats/README.md`. No command reads or writes them yet; `map`, `import` and `export` will. `--schema` still lists only the messages commands print (flyingrobots/parley-vous#238).

## [0.6.0] — 2026-11-28

### Changed (breaking)

- **The CLI writes [Parley-vous](https://github.com/flyingrobots/parley-vous) JSON Lines by default** (flyingrobots/theme-book#36). `suggest`, `theme` and `audit` are built on the `parley-vous` writer: stdout is a bootstrap line, one result line and `end`, and every line on either stream names its schema in `_schema`. The results are `theme-book.suggest.result`, `theme-book.theme.result` (the rendered theme as `text`, or the `path` written with `--out`, plus the audit with `--audit`) and `theme-book.audit.report`, each at `1.0.0` with its schema under `schemas/`. `--human` prints what 0.5.0 printed, byte for byte, on the streams 0.5.0 used, error messages included, apart from the version in a theme's header comment. Where this release changes what a run does (for example `--help` and `--schema`, `--dry-run`, the removed `--format` on `suggest` and `audit`, more than one audit file, and no writable place for a receipt) it prints the new behaviour's text instead. An output failure (a closed pipe, or a stream that cannot be written) prints nothing more and exits `4`, though a closed pipe can still exit `0` when the reader closes after the last write. 0.5.0 exited `0` silently on a closed pipe and crashed (exit `1`) on any other stream it could not write. `--human` keeps 0.5.0's text, not its exit statuses: the statuses below apply under `--human` too. `theme` keeps the theme on stdout and puts the `--audit` report, or with `--out` the `theme-book: wrote …` note, on stderr. `--schema` and `<command> --help` print discovery lines. `--help` no longer prints the 0.5.0 usage text; the options are listed in the CLI reference (`docs/topics/cli/README.md`). Each run leaves a receipt under `.parley-vous/receipts/` in the working directory (git-ignored, newest 50 kept), or under `$XDG_STATE_HOME/parley-vous/` (default `~/.local/state`) when the working directory cannot be written. With neither writable, every command but `eval` exits `3`.
- **Exit statuses follow Parley-vous spec §3.4.** A usage error (an unknown option, a missing argument, malformed input such as an unreadable color under any command or an audit file that is missing or cannot be read or parsed, or a `--book` extension that is refused, throws in `apply` or whose rules fail to resolve) is now `3`, not `2` (an unreadable color or audit file was `1`), and writes one `startup.failed` line on stderr (under `--human`, 0.5.0's `theme-book: <message>` line). `2` is a reported error: an `--out` path that cannot be written (`out.unwritable`), or a crash inside theme-book (`uncaught.exception`). `4` is an output failure. An incomplete audit is now `5`, not `3`, in the CLI and in the library's `AuditReport.exitCode`. A failed audit is still `1`.
- **`--format text|json` is gone from `suggest` and `audit`**: JSON Lines is the default and `--human` gives text. `theme --format` still chooses the theme's format.
- **`audit` takes one file.** 0.5.0 audited the first of several files and ignored the rest; more than one is now a usage error (exit `3`).
- **`--dry-run`** (a Parley-vous flag every command accepts) writes no declared output: `theme --out` returns the theme as `text` instead of writing the file. The receipt is still written.

### Migrating from 0.5.0

- **Write a theme to a file with `--out <path>`, not by redirecting stdout.** `theme-book theme … > tokens.css` now writes JSON Lines into `tokens.css` and exits `0`. Redirecting `--human` output still gives the theme, byte for byte as 0.5.0 wrote it: on every run 0.5.0 would also have completed, `--help` and `--schema` aside, `--human` adds nothing of the writer's own, not even a note naming the receipt, which is under `.parley-vous/receipts/`; with no writable place for a receipt it prints the writer's `startup failed startup.receipt_unwritable: …` line (`humanVerbatim`, flyingrobots/parley-vous#235).
- **Parse the result line, not the whole stream.** For example, `theme-book audit tokens.css | jq -c 'select(._schema.id == "theme-book.audit.report") | .report.status'`.
- **Remap exit statuses.** `3` now means a usage error, where it meant an incomplete audit. An unchanged 0.5.0 script that still passes `--format json` to `audit` gets `3` because the option is gone, not because the audit was incomplete. An incomplete audit is `5`. A closed pipe (`theme-book … | head`) is now `4` where it was `0`, which fails a `set -o pipefail` script.
- **`1` now means only a failed audit.** 0.5.0 also exited `1` for an unreadable color, an audit file that exists but cannot be read (a directory, or a file without read permission), an `--out` it could not write and a crash inside theme-book. An unreadable color or audit file is now `3`; an unwritable `--out` or a crash is `2`.
- **Pass `audit` one file.** A script that passed several and relied on the first being audited now gets `3`.
- **A `--` after the command no longer ends theme-book's options.** The writer takes the first `--` on the line and removes it, so `theme-book audit -- -t.css` is now refused (`unknown option "-t.css"`, exit `3`) where 0.5.0 audited `-t.css`. Give such a file as a path: `theme-book audit ./-t.css`.
- **Match diagnostics by their `code`, not their wording.** In default mode an error is a `parley-vous.error` or `parley-vous.startup.failed` line, and its `problem` text is not 0.5.0's message: a bad colour reads `the arguments could not be interpreted: Invalid CSS color: "x"`, and an unwritable `--out` gives the system's own error message under the code `out.unwritable`. Under `--human` the messages are 0.5.0's.

### Unchanged

- `eval` hands its streams to your script, so its output is the script's, not Parley-vous lines.

## [0.5.0] — 2026-11-28

### Added

- **`--mood corporate` and `--mood freak`: light and dark from one palette** (shadcn only;
  another preset is refused, exit `2`). The rules are fitted to seven famous light/dark pairs
  (Solarized, Gruvbox, Tokyo Night, One, Catppuccin, Rosé Pine, GitHub): the dark page takes the
  light theme's ink hue at about OKLCH L 0.24, never black; accents keep their hue and move
  together (dark L = (1 − b)(L + s) + b · 0.76, chroma × k), `corporate` at the fitted average
  (s 0.12, b 0.6, k 0.85) and `freak` unchanged, with the palette's own colors as flat fills;
  contrast is a floor in each mode. Destructive is a fixed red that holds white text and, in dark,
  is set for shadcn's 60% over the page; secondary and accent
  take the next palette colors that are not red, yellow or green, and a role left without one is a
  tint of the primary (so it carries a status-hued primary's hue); charts run light to dark, each bar clearing 3:1 on its mode's pages. The first
  colored seed is primary, whatever its lightness. Both are built for WCAG AA; `--generator` has
  no effect, and `--standard wcag-aaa|apca` sets the standard the theme is audited against, not its colors: the CSS header records the verdict (`audit=fail`), and `--audit` also prints the report and exits 1. See
  [docs/topics/derived-moods](docs/topics/derived-moods/README.md).
- **A benchmark against famous themes** (`scripts/benchmark/`): their verified palettes with
  sources, a method scorer (theme-book's move lands within OKLab 0.080 of the official accents,
  against 0.124 for a Material-style tone table (CIELAB L* 40 / 80, an approximation: Material's own tones are HCT)), a per-theme fit (`fit.ts`), a scoreboard page with a
  static SVG, and a Mermaid sankey drawn from a built book (each flow follows recorded references: dark accents
  from light ones, dark surfaces from the seed). The test suite
  fails if the move gets worse.
- **`suggest` refuses `--mood corporate|freak`** (exit `2`): those moods build a whole shadcn
  theme, so they belong to `theme`.
- **`chartsAdvisory`** in `evaluateAudit`, and **`theme-book audit --charts-advisory`**: chart
  bars against the page are reported but not required. Off by default. A derived mood turns it on
  only for a palette with no hue (stock shadcn's greys), and the theme's header then reads
  `audit=pass (wcag-aa, charts advisory)`, so `audit --charts-advisory` reproduces its verdict.
  The report gains a `chartsAdvisory` field.
- **The README specimen is a stack of light/dark pairs**, one row per theme, and a test fails if
  any two of its elements overlap.

### Changed

- **The `shadcn` preset's rules version is 1.1.0**, for the two new moods; every other mood's
  rules are unchanged. An extension naming `shadcn@1.0.0` is refused, as for any version change.
- **design-book is a vendored build of `main` at `2d80b33`**, nine commits past the 0.26.0
  release: a book that measures APCA itself, contrast thresholds given as text styles, and
  selectors rendered as `var()`. No release contains them yet (meodai/design-book#5). Recipes
  record `designBookVersion` as `0.26.0+main.2d80b33`. `install.sh` stages `vendor/`. See
  [`vendor/README.md`](vendor/README.md).

## [0.4.0] — 2026-11-23

### Added

- **Book extensions: a site's own rules on top of a preset** (flyingrobots/theme-book#22).
  `theme-book theme --book <file.ts>` loads a module that names itself, its version, and the
  preset and preset rules version it extends, and overrides rules through `apply`. The rule
  constructors are passed in, so the file needs no imports. An extension may only override tokens
  the preset emits, and is audited like a preset. Without `--preset`, its parent decides.
- **Versioned preset rules.** Each preset declares a rules version, independent of the tool's
  (`shadcn`, `semantic` and `slide-deck` start at 1.0.0). An extension naming any other version
  is refused with exit `2`. A fingerprint of each preset's rules is recorded per version, and a
  test fails when a rule changes without a version bump. The fingerprint covers each token's rule
  expression in every mood, every standard and three kinds of seed set (one chromatic seed, an
  achromatic seed, two seeds), so a change confined to an achromatic, second-seed, AAA or APCA
  branch is caught. It also covers what those rules build on, sampled at fixed seeds: every helper
  scope's tokens (the pools, `inks`, `accentSeeds`), the preset's extras (slide-deck's fonts,
  radius and shadows), the pools each generator makes, and the rules at seeds either side of the
  achromatic threshold (flyingrobots/theme-book#24). Tests mutate a copy of `src/` and check that
  each of these changes the fingerprint. The fingerprint was widened before any release recorded
  one, so no extension was ever checked against the narrower one, and the rules versions stay at
  1.0.0.
- **Strict extension headers.** Versions follow semver's core form, so `01.0.0` is refused;
  an explicitly empty `--book=` is refused rather than ignored. The recipe command quotes
  the `--book` path as a POSIX shell word, so it replays literally.
- **The hash names the extension module, which may import nothing; an extension that reads
  files at runtime is outside the contract** (flyingrobots/theme-book#24). An extension is imported
  from a private copy of the bytes it was hashed from, so reloading a rewritten file in one process
  applies the new rules, never a cached module, and a path with a backslash, quote, `#` or `?`
  loads. Before importing, theme-book scans those bytes: a static import, a re-export, `import()`
  and `require` of any form, and `import.meta` are refused with exit `2`, naming the import, before
  any of the extension's code runs. Type-only imports are erased and allowed. A runtime API that
  reads a file (`Bun.file`, `Bun.spawn`, `fetch`) cannot be refused by scanning; that is why such
  an extension is outside the contract rather than refused. The extension loader does not make
  `design-book` resolvable.
- **`--book-sha256 <hex>`** refuses an extension whose SHA-256 differs, with exit `2`, before
  importing it. The recipe `command` records it ahead of `--book`, so replaying the command
  refuses a rewritten extension. A bare `--book` verifies nothing; it records the hash of whatever
  it loaded.
- **`recipe.book`** in `--format json`: the preset, its rules version and, with `--book`, the
  extension's name, version and SHA-256. The recipe `command` includes `--book-sha256` and
  `--book`.
- **Extension errors exit `2` and name the extension.** An `apply` that returns a promise is
  refused, and `set()` throws once `apply` has returned, so no rule lands after the theme is
  built. An error thrown by `apply`, or by resolving the rules once an extension has set them,
  exits `2` with the extension's name, version and path.
  Loading a module runs its top-level code, so an extension's top-level code runs before its
  header is checked; the README and skill say so.

### Fixed

- **`--native` and `w3-tokens` emitted tokens the preset does not have** (a regression in
  v0.3.0, fixed in c97dcc8). Both render the whole book, and v0.3.0 registered tokens in presets
  that do not emit them: `shadcn` emitted `light-`/`dark-destructive-foreground`, and
  `slide-deck` emitted the eight `sidebar-*` tokens in each mode (`sidebar`,
  `sidebar-foreground`, `sidebar-primary`, `sidebar-primary-foreground`, `sidebar-accent`,
  `sidebar-accent-foreground`, `sidebar-border`, `sidebar-ring`). Each preset now registers only
  the tokens it emits. Plain `css` and `--format json` were not affected, and `semantic` was not
  affected in any format.
- **The audit checks `sidebar-ring` and `sidebar-border` without a page background** (c97dcc8).
  In v0.3.0 these pairs were only added when the file also defined `background` or `surface`, so a
  file with sidebar tokens alone passed with its sidebar ring unchecked. `sidebar-ring` on
  `sidebar` is now a required ui-graphic pair and `sidebar-border` on `sidebar` a border advisory
  whenever `sidebar` is defined.
- The README and skill said theme-book was "paired with skill.color-expert, plus culori", which
  read as if culori were paired. culori is a runtime dependency like design-book, poline and
  rampensau; color-expert is the separate skill theme-book pairs with.

## [0.3.0] — 2026-11-22

### Changed

- **The `shadcn` preset now emits stock shadcn's token set** (flyingrobots/theme-book#19). It was
  written from an older shadcn theme and had drifted: it emitted `destructive-foreground`, which
  current shadcn does not define, and omitted the eight `sidebar-*` tokens current shadcn does.
  It now matches the `src/index.css` that `shadcn init` writes (CLI 4.23.0), checked by a test
  against that file. The `slide-deck` and `semantic` presets are unchanged.
- **Sidebar tokens are solved, not copied.** `sidebar` sits one neutral step off `background`
  (light) or at the card level (dark); `sidebar-foreground`, `sidebar-primary`,
  `sidebar-accent` and their foregrounds use the page-level rules re-solved against the sidebar's
  own surface; `sidebar-ring` follows `sidebar-primary`.
- **The audit checks the sidebar's ring and border against the sidebar.** `sidebar-ring` on
  `sidebar` is a required ui-graphic pair and `sidebar-border` on `sidebar` a border advisory. The
  sidebar's text pairs were already covered by the `<base>-foreground` rule.
- **The specimen draws the destructive button as stock shadcn does**: destructive text on a
  destructive tint, since there is no `destructive-foreground`.

## [0.2.1] — 2026-11-21

### Added

- **`skills/theme-book/CHANGELOG.md`.** The skill is synced into an agent hub and travels apart
  from this repository, so it now carries its own history. `RELEASE.md` requires updating both.

## [0.2.0] — 2026-11-21

### Added

- **Polarity advisory in `theme-book audit`.** WCAG 2.x scores a pair identically in both
  directions, so a dark theme can clear AA or AAA while reading materially worse than its light
  counterpart. The audit now reports required text pairs that pass the requested WCAG standard but
  that APCA rates below `Lc 75` (fluent body reading), in both the text and JSON reports as
  `polarityAdvisories`. **Advisory only — the exit code is unchanged**, because WCAG is the
  conformance standard and APCA, the WCAG 3 candidate, has no legal standing yet. Auditing under
  `--standard apca` raises none.
- `APCA_FLUENT_READING` and the `PolarityAdvisory` type are exported from `src/audit`.
- The skill gains a **"Which Standard, and When"** section documenting the polarity problem and the
  APCA `Lc` thresholds.

### Changed

- **The README specimen has a transparent canvas.** It painted a hardcoded `#18181b` backdrop that
  fought whatever page embedded it; each panel already paints its own themed background, so the
  backdrop was doing no work. Verified against white and GitHub dark.
- **The specimen uses one uniform 24px gutter.** It was 24px horizontally but 16px between rows with
  20px top and bottom, which read as uneven. The canvas is now 1200×832.

### Known

- A theme can pass `--standard wcag-aaa` and still fail `--standard apca`; that is the polarity
  problem the advisory exists to surface, not a defect in either check.
- `audit --fix` reports suggested fixes but does not write them to the file.
