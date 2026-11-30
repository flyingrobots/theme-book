# The theme-book CLI

This is the reference for the `theme-book` command: how it installs, what each subcommand does, how a site extends a preset with its own rules, and the contracts the audit keeps. The [README](../../../README.md) is the tour; this page is where to look things up.

> [!NOTE]
> Agent-written on 2026-11-28 from the README it replaces, and not yet reviewed by a human.

## Install

theme-book runs on [Bun](https://bun.sh/) from an isolated runtime in `~/.theme-book/`, not from a checkout. There is no npm package.

```bash
git clone https://github.com/flyingrobots/theme-book.git
cd theme-book
./install.sh
```

_Listing 1. Installing from a checkout. Run it again after pulling to update the installed copy._

`install.sh` resolves paths canonically, stages the runtime into `~/.theme-book/` (marked with `.theme-book-install`, and refusing to overwrite an unrelated non-empty directory), installs production dependencies with `--frozen-lockfile` (design-book from the tarball in `vendor/`), symlinks `~/.local/bin/theme-book`, and syncs `skills/theme-book/` into the agent hub when `sync-agents` from [`agent-hub`](https://github.com/flyingrobots/agent-hub) is installed.

Editing `src/` in a checkout changes nothing until `install.sh` runs again.

## Commands

theme-book has five subcommands. `theme` builds themes, `audit` checks existing ones, `specimen` draws one as a picture, `suggest` proposes companion colors, and `eval` runs your own design-book scripts.

| Command | What it does |
| --- | --- |
| `theme` | Builds a reactive `DesignBook` (`light`, and `dark`) from one or more seed colors, a mood, a chart palette generator (`oklch`, `poline`, `rampensau`) and a contrast standard (`wcag-aa`, `wcag-aaa`, `apca`). Emits CSS (`:root` and `.dark` in gamut-safe `oklch()`, or hex with `--hex`), provenance JSON with a reproducible `recipe`, W3C Design Tokens JSON, or an SVG dependency graph. |
| `audit` | Checks a CSS file (`@layer base`, `@supports`, `@media (prefers-color-scheme: dark)`, `:root.dark`, `html.dark`, shadcn's bare HSL triples, `var()` aliases), theme-book JSON or W3C DTCG JSON at full floating-point precision, without rounding before comparing or dropping alpha. `--fix` proposes pair-local repairs verified against the selected standard. |
| `specimen` | Draws the SVG UI specimen (the README's Figure 1) for one theme: a light panel and a dark panel side by side, each a mock release dialog with buttons, an input with its focus ring and a five-bar chart, and the mode's audit status in a pill. From `--seed` it builds the theme as `theme` would; from a CSS or JSON token file it draws the file's own colors. |
| `suggest` | Generates gamut-safe candidate pools and runs design-book selectors (`mostVivid`, `closest`, `furthestFrom`, `leastVivid`, `bestContrastWith`, `minContrastWith`, `colorMix`, `shade`) against a target surface. |
| `eval` | Runs a TypeScript file (or stdin, with `-`) from any directory with `design-book`, `poline`, `rampensau` and `culori` resolved from `~/.theme-book/node_modules/`, keeping the target repository free of AGPL runtime dependencies. |

_Table 1. The five subcommands. `theme-book <command> --help` prints, as JSON Lines, each command's intent, effects and the schemas of its messages, but not its options; [Options](#options) lists them._

## Output: Parley-vous JSON Lines

`theme`, `audit`, `specimen` and `suggest` write [Parley-vous](https://github.com/flyingrobots/parley-vous) JSON Lines on stdout and stderr: one JSON object per line, each naming its schema in `_schema`. Add `--human` (or `--humanize`) for prose, which is what 0.5.0 printed, byte for byte, on the streams 0.5.0 used, error messages included, apart from the version in a theme's header comment: `theme` puts the theme on stdout, and the `--audit` report on stderr, or with `--out` the note `theme-book: wrote <format> theme to <path>` on stderr and the report on stdout. Where this release changes what a run does (for example `--help` and `--schema`, `--dry-run`, the removed `--format` on `suggest` and `audit`, more than one audit file, and no writable place for a receipt) it prints the new behaviour's text instead. An output failure (a closed pipe, or a stream that cannot be written) prints nothing more and exits `4`, though a closed pipe can still exit `0` when the reader closes after the last write. 0.5.0 exited `0` silently on a closed pipe and crashed (exit `1`) on any other stream it could not write. `--human` keeps 0.5.0's text, not its exit statuses: the statuses in [Table 6](#the-audit-contract-and-exit-codes) apply under `--human` too. Nothing else switches the format; a terminal does not.

A run's stdout is a bootstrap line (`parley-vous.run.bootstrap`), the command's one result line, and an `end` line carrying the exit status. Table 2 names each command's result.

| Command | Result line (`_schema.id`, version `1.0.0`) | Carries |
| --- | --- | --- |
| `suggest` | `theme-book.suggest.result` | `suggestion`: the seeds, the surface and the suggested colors with their contrast |
| `theme` | `theme-book.theme.result` | `format`, `preset`, `mood`; the rendered theme as `text`, or the `path` it was written to with `--out`; the `audit` with `--audit` |
| `audit` | `theme-book.audit.report` | `file` and the `report`: status, exit code, standard, every pair and the coverage |
| `specimen` | `theme-book.specimen.result` | `source` (`seeds` or `file`), the `file` or the `preset`, `mood` and `generator`; the `standard`, the `modes` drawn, the `audit` status and counts, the `substitutions`; the SVG as `text`, or the `path` it was written to with `--out` |

_Table 2. Each command's result message. The schemas are in [`schemas/`](../../../schemas/); `theme-book --schema` prints them._

Each run also leaves a receipt under `.parley-vous/receipts/` in the working directory: the same lines plus what the run decided, including its arguments and the full result (a `theme` receipt holds the whole rendered theme). The writer creates `.parley-vous/.gitignore` holding `*`, so git ignores the directory, and it keeps the newest 50 theme-book receipts there. If the working directory cannot be written, the receipt goes to `$XDG_STATE_HOME/parley-vous/<digest>/receipts/` (`~/.local/state` when `XDG_STATE_HOME` is unset or not absolute) without a warning. If `.parley-vous/.gitignore` already exists without a line `*` (or with a negation that can re-include `receipts/`), the writer leaves it alone, the receipt goes to the state directory, and a `receipt.relocated` warning line appears on stderr (in default mode; `--human` prints no warning). The bootstrap line's `paths.receipt` says where. Under `--human` the bootstrap line is not printed, so nothing names the receipt's location: it is under `.parley-vous/receipts/` in the working directory, or under `$XDG_STATE_HOME/parley-vous/` (`~/.local/state` by default) when the working directory cannot be written or its `.parley-vous/.gitignore` is a user's file. If neither place can be written, every command except `eval` refuses to run: exit `3`, with one `startup.failed` line of code `startup.receipt_unwritable` on stderr (under `--human`, the writer's `startup failed startup.receipt_unwritable: …` line). Under `--human` a usage error is reported first, as 0.5.0's `theme-book: <message>` line. 0.5.0 needed no writable directory. In default mode a usage error writes one `startup.failed` line on stderr and nothing on stdout; it leaves no receipt, though `.parley-vous/` may already have been created. Under `--human` it writes 0.5.0's `theme-book: <message>` line instead and creates nothing, because theme-book checks the arguments before the writer starts.

`--dry-run` writes no declared output: `theme --out <path>` then carries the theme as the result line's `text` instead of writing the file, and the bootstrap line says `"dry_run": true`. The receipt is still written.

`eval` is the exception. It hands its streams to your script, so what it prints is the script's own output.

### Build light and dark themes

`theme` takes seeds, a preset and a mood. Listing 2 shows the common combinations.

```bash
# shadcn/ui (:root + .dark OKLCH CSS variables) with a contrast audit
theme-book theme --seed "#2563eb" --preset shadcn --mood editorial --generator poline --audit

# High contrast: defaults to wcag-aaa and solves every text and status fill at 7:1
theme-book theme --seed "#2563eb" --preset shadcn --mood high-contrast --audit

# Light and dark from one palette: corporate is quiet, freak puts every palette color on show
theme-book theme --seed "#e88e8d" --seed "#79cce2" --seed "#d1a45f" --seed "#60bd90" \
  --seed "#cfa0e8" --seed "#292c2f" --preset shadcn --mood corporate --audit

# APCA-verified two-seed theme (seed-1 tints --accent)
theme-book theme --seed "#c2410c" --seed "#0f766e" --preset shadcn --mood vivid --generator rampensau --standard apca --audit

# Slide-deck tokens, W3C Design Tokens JSON, or an SVG dependency graph
theme-book theme --seed "#0f766e" --preset slide-deck --format css
theme-book theme --seed "#2563eb" --preset semantic --format w3-tokens
theme-book theme --seed "#2563eb" --preset shadcn --format svg --out graph.svg
```

_Listing 2. Common `theme` runs. The `corporate` and `freak` moods are described in [derived moods](../derived-moods/README.md)._

Every run writes its own replay command as the first line of the CSS, and `--format json` records it in `recipe.command` (inside the result line's `text`). A run with `--book` adds a comment line naming the book extension as `name@version` with its SHA-256.

### Audit and repair existing themes

`audit` reads a token file and checks every foreground and background pair it can find. Listing 3 shows the common forms.

```bash
theme-book audit path/to/tokens.css
theme-book audit path/to/tokens.css --standard wcag-aaa --fix
theme-book audit path/to/tokens.css --standard apca --fix --strict-borders
theme-book audit path/to/theme.json --human
theme-book audit path/to/tokens.css --charts-advisory
```

_Listing 3. Common `audit` runs (illustrative: `path/to/tokens.css` and `path/to/theme.json` stand for your own files). `--charts-advisory` reports chart bars without requiring them, as a hueless `corporate` or `freak` theme's header asks._

[Contrast auditing](../contrast-auditing/README.md) explains which standard to ask for and how to read the result.

### Draw a specimen

`specimen` draws a theme as an interface, so a person or an agent can look at it. It takes seeds, as `theme` does, or one token file, as `audit` does.

```bash
theme-book specimen --seed "#2563eb" --mood editorial --out specimen.svg
theme-book specimen --seed "#2563eb" --preset semantic --human > semantic.svg
theme-book specimen path/to/tokens.css --standard wcag-aaa --out specimen.svg
```

_Listing 4. Common `specimen` runs (the last is illustrative: `path/to/tokens.css` stands for your own file). With `--human` the SVG alone goes to stdout; without it, the SVG is the result line's `text`._

![A light panel and a dark panel, each a mock release dialog in a blue shadcn theme, with an audit pill reading 18/18 wcag-aa and a five-bar chart](../../../test/fixtures/specimen/seed-2563eb-editorial.svg)

_Figure 1. `theme-book specimen --seed "#2563eb" --mood editorial`. This is the golden the test suite compares the command's output with, so it is the command's current output._

The specimen draws shadcn's tokens. A token file that names them differently is drawn from the nearest token it has, and the result line lists each such substitution in `substitutions`: the `semantic` vocabulary's `surface` is drawn for `background`, `ink` for `foreground`, `accent` for `primary` and `focus` for `ring`; a missing `card` or `muted` is drawn from a surface nearer the page, and a missing ink from `foreground`. Only a mode with a page (`background` or `surface`) and an ink (`foreground` or `ink`) is drawn, so a file with only `:root` draws one light panel; a file with neither in any mode is a usage error. A missing `destructive` (and `danger`) or `chart-N` is drawn as an unfilled dashed frame with `from: null`, rather than in an invented color. A color outside sRGB is reduced in chroma until it fits, which is how a browser shows it.

Translucent colors are composited as the audit composites them, so the picture shows the pair the pill reports: a translucent surface (`card`, `muted`, a button, a bar) and an edge (`border`, `ring`) over the mode's page, and a translucent ink over the surface it is drawn on. The page itself is drawn opaque.

Each pill reports its own mode: `Audit fail` when one of that mode's required pairs fails; `Audit incomplete` when one could not be measured, the mode has none, or a color token was skipped inside an unsupported conditional rule, which the audit places in no mode; otherwise `✓ n/n <standard>`. A mode that is not drawn has no pill, so a pair that fails only there (possible in a JSON file whose dark mode has no page) shows in the result line's `audit.status`, not in a pill. A file is audited at `--standard` (default `wcag-aa`); a built theme at its own standard. The pills never set the exit status: a successful `specimen` exits `0` whatever they say, and `audit` is the command that gates. The output is deterministic: the same arguments give the same bytes.

### Suggest companion colors

`suggest` proposes colors that work with a seed on a given surface. It refuses `--mood corporate` and `--mood freak` (exit `3`, a usage error), which build whole themes and belong to `theme`.

```bash
theme-book suggest --seed "#2563eb" --mood editorial --generator poline
theme-book suggest --seed "#d97706" --surface "#0f172a" --generator rampensau --count 10 --human
```

_Listing 5. Common `suggest` runs._

`suggest` proposes colors to choose from; to build them into a theme, pass the ones you choose to `theme` as seeds.

### Run your own design-book scripts

`eval` runs a script with theme-book's libraries already resolved, so a private experiment needs no install of its own.

```bash
theme-book eval my-book.ts
theme-book eval - < my-book.ts
```

_Listing 6. Running a script from a file or from stdin (illustrative: `my-book.ts` stands for your own script)._

These five commands cover building, checking, showing, choosing and experimenting.

## Extend a preset with your own rules

A site that needs a preset with a few rules changed writes a book extension rather than forking the preset. The extension names itself, its own version, and the preset and rules version it extends. Its rules are design-book expressions built with constructors passed to `apply`, so the file needs no imports, and may have none.

```ts
// school.book.ts
export default {
  name: "school",
  version: "1.0.0",
  extends: { preset: "shadcn", version: "1.1.0" },
  apply({ dark, rules }) {
    dark.set("background", rules.closest(rules.color("oklch(0.145 0 0)"), rules.ref("neutrals")));
  },
};
```

_Listing 7. An extension that picks the dark page from the preset's neutral pool._

```bash
theme-book theme --book school.book.ts --seed "#0f766e" --mood editorial --standard wcag-aaa --audit
```

_Listing 8. Building with the extension. Under `editorial` it passes WCAG AAA (observed with v0.5.0: 36 passed, 0 failed, 6 advisory)._

The `corporate` and `freak` moods build only the `seeds` and `palette` helper scopes, and their `dark` does not extend `light`, so this extension, which refers to `neutrals`, exits `3` under them, naming the extension and the unresolved rule. Table 3 lists the contract an extension runs under.

| Rule | What it means |
| --- | --- |
| Rules are versioned | Each preset has a rules version, independent of the tool's version. An extension naming any other version is refused (exit `3`) with the installed version in the message, so an extension never silently runs against rules it was not written for. |
| No new tokens | An extension may only override tokens the preset emits. |
| Audited like a preset | `--audit` checks the extended theme exactly as it checks a preset. |
| Provenance | `--format json` records `recipe.book`: the preset, its rules version, and the extension's name, version and SHA-256. The hash names the extension module, which may import nothing; an extension that reads files at run time is outside the contract. theme-book loads a private copy of exactly the bytes it hashed, after scanning them: a static import, a re-export, `import()` and `require` of any form, and `import.meta` are refused (exit `3`, naming the import) before any of the extension's code runs. Type-only imports are erased and allowed. A run-time API that reads a file (`Bun.file`, `Bun.spawn`, `fetch`) cannot be refused by scanning, which is why such an extension is outside the contract rather than refused. |
| Replay verifies the hash | `--book-sha256 <hex>` refuses an extension whose SHA-256 differs (exit `3`) before importing it. The recipe command includes it, so replaying the command refuses a rewritten extension. Without the flag, `--book` loads whatever the file holds and records its hash. |
| The recipe's path is relative | The recipe command records `--book` as a path relative to the working directory the run used, however it was given, because a replay resolves `--book` against its own working directory: run the command from the same place in any checkout and it finds a book extension kept inside that checkout. A book extension outside the working directory is recorded with `..`, so the command finds it only where it sits at the same place relative to the working directory. A symlink on the path below the working directory (`books -> /shared`) is kept as written; only a link to the working directory itself or a directory above it (macOS's `/var` for `/private/var`) is resolved. A name starting with `-` is recorded as `./-…`. Only where no relative path exists (on Windows, another drive) is the absolute path kept. |
| A name is an identifier | The name goes into a CSS comment, so a name containing `/*`, `*/` or a line break (line feed, carriage return, form feed, U+2028, U+2029) is refused when the book extension loads (exit `3`). |
| Top-level code runs first | Loading a module runs its top-level code, so an extension's top-level code runs before its header (name, versions, `apply`) is checked. Keep everything inside `apply`. |
| `apply` is synchronous | An `apply` that returns a promise is refused (exit `3`), and `set()` throws once `apply` has returned. |
| Errors name the extension | An error thrown by `apply`, or by resolving the rules it set, exits `3` with the extension's name, version and path. The theme is built before the bootstrap line, so this is a usage error. |
| Streams are theme-book's | In default mode an extension's `console` output is captured into the receipt, but a direct `process.stdout.write` or `process.stderr.write` reaches the stream ahead of the bootstrap line and breaks it; never write to the streams from an extension. |
| Under `--human`, it runs before capture | Under `--human`, theme-book interprets the arguments before the writer starts, so that a usage error prints 0.5.0's text. The extension is loaded, and `apply` runs, then: before the writer's console capture begins, so its `console` output reaches the streams rather than the receipt. |
| The parent decides the preset | Without `--preset`, the extension's parent decides the preset. |

_Table 3. The contract an extension runs under. Each rule keeps an extension from running against rules, or code, it was not written for._

| Preset | Rules version |
| --- | --- |
| `shadcn` | 1.1.0 |
| `semantic` | 1.0.0 |
| `slide-deck` | 1.0.0 |

_Table 4. Each preset's rules version, which an extension's `extends.version` must name exactly._

An extension changes a preset's rules without forking it, and is refused the moment it no longer matches them.

## Design decisions

These rules belong to theme-book itself, as distinct from the libraries it builds on. They govern the presets' classic moods; `corporate` and `freak` follow [their own rules](../derived-moods/README.md).

| Decision | What it means |
| --- | --- |
| Exact seed domain | Opaque, in-gamut 8-bit sRGB hex inputs (`#rrggbb`) are kept verbatim in `brand.seed-0` without an OKLCH round trip, and `formatOklchCss()` keeps the emitted `oklch()` string inside sRGB so it parses back to the exact hex. |
| Token set (`shadcn`) | Exactly stock shadcn's: `background` through `ring`, `chart-1..5`, and the eight `sidebar-*` tokens, with no `destructive-foreground` (current shadcn has none). A test compares it with the `src/index.css` that `shadcn init` writes. |
| Sidebar | `sidebar` is one neutral step off `background` in light and at the card level in dark; its foreground, primary and accent pairs reuse the page-level rules solved against the sidebar's own surface, and the audit checks `sidebar-ring` and `sidebar-border` against `sidebar`. |
| `primary` against `background` | Chosen with `closest(ref("brand.seed-0"), pool(brandSolvableLight\|Dark), { readableOn: background, readableContrast: 4.5 })`. `primary` stays at 4.5:1 or more against `background` even under `wcag-aaa`, since it is a UI fill, not body copy, while `primary-foreground` on `primary` and every status fill (`destructive`, `success`, `warning`, `danger`) meet the full text standard through standard-filtered `DesignBook` scopes. |
| `secondary` and `accent` | In `shadcn` and `slide-deck`, these stay quiet primary tints on single-seed themes; `--accent` tints from a second hue only when a second `--seed` is given. |
| `chart-1..5` | Driven by `--generator` and all seeds, mapped to polarity-safe lightness and chroma so every bar clears 3:1 WCAG and APCA `\|Lc\| >= 45`. If a narrow generator arc falls below `0.8 × effectiveChroma` minimum pairwise OKLab distance, evenly spaced synthetic spokes are added and reported in `chartDiagnostics`. |
| Reproducible recipes | `--format json` exports a versioned `recipe` (`toolVersion`, `designBookVersion`, `rawSeeds`, `preset`, `mood`, `generator`, `standard`, `formatOptions`, `command`, `book`) alongside the full `DesignBook` rule expressions and dependencies. |

_Table 5. Decisions behind the classic moods. Each one is a rule a theme can be checked against, not a palette choice._

These decisions are why a classic theme's colors can be traced to a rule and replayed.

## The audit contract and exit codes

`theme`, `audit`, `specimen` and `suggest` exit with one of the statuses in Table 6. `0`, `2`, `3` and `4` mean what [Parley-vous spec §3.4](https://github.com/flyingrobots/parley-vous) says they mean; `1` and `5` are theme-book's own. `eval` exits with its script's own code, so its `1` is not an audit failure.

| Status | Meaning | Exit code |
| --- | --- | --- |
| `pass` | Every applicable required check (`text` and `ui-graphic`) was evaluated at full precision and passed | `0` |
| `fail` | One or more required checks failed (incomplete coverage, if any, is also reported) | `1` |
| `incomplete` | No known required failures, but required evidence could not be verified (an unresolved or cyclic `var()`, an out-of-sRGB-gamut color, an unknown translucent backdrop, an unsupported conditional `@media` override, or no required pairs) | `5` |
| (error) | The command failed after its bootstrap line and reported a structured `error` line, such as an `--out` path that cannot be written (`out.unwritable`), or a crash inside theme-book itself (`uncaught.exception`) | `2` |
| (usage) | Caught before the bootstrap line, with one `startup.failed` line on stderr (under `--human`, 0.5.0's `theme-book: <message>`) and nothing on stdout: an unknown option, a missing argument, malformed input (an unreadable color, an audit file that is missing, cannot be read or cannot be parsed, more than one audit file), or a `--book` extension that is refused, throws or whose rules fail to resolve. No writable place for the receipt is also `3`: a `startup.failed` line with code `startup.receipt_unwritable`, which under `--human` is the writer's `startup failed startup.receipt_unwritable: …` line, not a `theme-book:` line | `3` |
| (output) | stdout, stderr or the receipt could not be written, such as a closed pipe (`theme-book … \| head`), which 0.5.0 ignored | `4` |

_Table 6. Exit statuses. An exit of `5` is never a pass: it means a required check could not be made. Before 0.6.0 it was `3`, a usage error was `2`, and an unreadable color, an unreadable audit file, an unwritable `--out` and a crash were `1`._

Table 7 states how the audit measures.

| Policy | What it means |
| --- | --- |
| Precision and alpha | Colors are parsed into full-precision floating-point sRGB (no 8-bit quantization before measuring) and compared against unrounded thresholds. Translucent foregrounds composite over opaque backgrounds in sRGB; translucent non-root tokens (such as shadcn's `oklch(1 0 0 / 10%)` borders) composite over the mode's opaque `background`, with the assumption recorded; translucent root backgrounds are marked `unverified` (exit `5`). |
| sRGB gamut (Tailwind v4) | WCAG 2.x and APCA are evaluated on sRGB channels; colors outside the sRGB gamut (such as wide-gamut P3 stops in stock Tailwind v4 palettes) are marked `unverified` (exit `5`) rather than clamped into a false pass. |
| APCA threshold | `--standard apca` uses `\|Lc\| >= 60` for text and `\|Lc\| >= 45` for UI graphics as a content-text baseline. APCA guidance varies by font size and weight, so treat `Lc 60` as a declared policy threshold, not a guarantee for small or thin text. |
| Pair-local `--fix` | Repairs verify serialized `oklch()` candidates against that pair's exact standard and threshold, returning `status: "fixed"` (`verified: true`) or `status: "no-solution"` (`verified: false`). |

_Table 7. How the audit measures. None of these rounds a near miss into a pass._

The audit fails closed: it passes only what it measured, at full precision, against the threshold you asked for.

## Options

Each command takes the options in Table 8, and every command but `eval` also takes the writer's own `--human` (or `--humanize`), `--dry-run`, `--schema` and `--help`. A value option takes its value as the next argument or after `=` (`--seed=#2563eb`); given twice, the last one wins, except `--seed`, which repeats. A `--` ends the writer's own flags and is removed, so it does not end theme-book's options: give a file whose name begins with `-` as a path (`./-t.css`).

| Command | Option | Values | What it does |
| --- | --- | --- | --- |
| `theme`, `suggest` | `--seed <color>` | any CSS color culori reads; repeatable | The palette to build from, primary first. An unreadable color is a usage error (exit `3`). Bare arguments are seeds too. |
| `theme`, `suggest` | `--mood` | `neutral` (default), `muted`, `vivid`, `editorial`, `high-contrast`; `theme` also takes `corporate` and `freak` | The mood's rules for chroma, contrast and tints. `suggest` refuses `corporate` and `freak` (exit `3`). |
| `theme`, `suggest` | `--generator` | `oklch` (default), `poline`, `rampensau` | The candidate and chart palette generator. |
| `theme` | `--preset` | `shadcn` (default, or the `--book` extension's parent), `semantic`, `slide-deck` | The token set to build. |
| `theme`, `audit` | `--standard` | `wcag-aa`, `wcag-aaa`, `apca` | The contrast standard. `theme` defaults to `wcag-aaa` under `high-contrast` and `wcag-aa` otherwise; `audit` defaults to `wcag-aa`. |
| `theme` | `--format` | `css` (default), `json`, `w3-tokens`, `svg` | The rendered theme's format. |
| `theme` | `--hex` | flag | Emit hex instead of `oklch()`. |
| `theme` | `--native` | flag | Emit design-book's native CSS, with `var()` references and `color-mix()`, instead of resolved colors. |
| `theme` | `--audit` | flag | Audit the built theme; the result line carries the report, and a failing or incomplete audit sets the exit status (`1`, `5`). |
| `theme` | `--out <path>` | a file path | Write the theme to the file; the result line carries the `path` instead of the `text`. A path that cannot be written is an `out.unwritable` error (exit `2`). |
| `theme` | `--book <path>` | a book extension module | Change the preset's rules; see [Extend a preset with your own rules](#extend-a-preset-with-your-own-rules). |
| `theme` | `--book-sha256 <hex>` | 64 hex digits; needs `--book` | Refuse the extension unless its SHA-256 matches. |
| `suggest` | `--surface <color>` | any CSS color culori reads | The surface the suggestions must read on. Without it, or with an empty value (`--surface=`), the palette's lightest neutral, or its darkest with `--polarity dark`. |
| `suggest` | `--polarity` | `light`, `dark` | Which default surface to suggest for when `--surface` is not given. The surface's own lightness decides the reported polarity. |
| `suggest` | `--count <n>` | a number, at least `1`; default `8` | How many suggestions to return. |
| `audit` | `<file>` | one CSS, theme-book JSON or W3C DTCG JSON file | The token file to audit. More than one is a usage error (exit `3`). |
| `specimen` | `--seed <color>` | any CSS color culori reads; repeatable | Build the theme to draw from these seeds, as `theme` does. Bare arguments are a file, not seeds. |
| `specimen` | `--preset`, `--mood`, `--generator` | as for `theme` | The theme to build. With a file they are a usage error (exit `3`): a file's tokens are drawn as they are. |
| `specimen` | `<file>` | one CSS, theme-book JSON or W3C DTCG JSON file | Draw this file's tokens instead of building a theme. Giving a file and `--seed`, or neither, or more than one file is a usage error (exit `3`). |
| `specimen` | `--standard` | `wcag-aa`, `wcag-aaa`, `apca` | The standard the pills report. A file defaults to `wcag-aa`; a built theme to `theme`'s default. |
| `specimen` | `--out <path>` | a file path | Write the SVG to the file; the result line carries the `path` instead of the `text`. A path that cannot be written is an `out.unwritable` error (exit `2`). |
| `audit` | `--fix` | flag | Propose pair-local repairs, each verified against the standard. |
| `audit` | `--strict-borders` | flag | Require `border`, `input` and `sidebar-border` contrast instead of reporting it as advisory. |
| `audit` | `--charts-advisory` | flag | Report chart bars against the page without requiring them. |

_Table 8. Every option, by command. `theme-book <command> --help` does not list them, so this table is the reference for options._

An unknown option, or a value outside the ones listed, is a usage error: exit `3` before the bootstrap line.
