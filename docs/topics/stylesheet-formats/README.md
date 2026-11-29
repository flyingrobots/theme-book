# The stylesheet file formats

[ADR 0001](../../adr/0001-map-any-stylesheet-onto-theme-book-roles.md) brings any stylesheet into theme-book through three JSON files: a dialect, a token map and a role file. This page describes every field of each. Each format has a JSON Schema under [`schemas/`](../../../schemas), at version `1.0.0` and versioned on its own, and a valid example under [`schemas/examples/`](../../../schemas/examples). The words used here are defined in [`GLOSSARY.md`](../../../GLOSSARY.md).

No command reads or writes these files yet. `map` (flyingrobots/theme-book#46), `import` (flyingrobots/theme-book#49) and `export` (flyingrobots/theme-book#52) are the first.

| File | Says | Written by | Read by | Bound to |
| --- | --- | --- | --- | --- |
| Dialect | How one vocabulary's token names become roles | A person, an agent, or shipped with theme-book | `map` | Nothing: one dialect serves every stylesheet in its vocabulary |
| Token map | What each token in one stylesheet is: its colours, its role, what decided the role | `map`, then edited in approval | `import`, `export` | Its stylesheet, by SHA-256 |
| Role file | A theme's colours under theme-book's roles, per mode | `import`, and the commands that work on roles | Those commands, and `export` | Its stylesheet and token map, by SHA-256, when `import` wrote it |

_Table 1. The three formats. A dialect is reusable; a token map and a role file each belong to one stylesheet._

## Rules common to all three

- **`_schema`** names the file's format and version, `{ "id": "theme-book.token-map", "version": "1.0.0" }`, so a reader can check a file before trusting it.
- **No other fields.** Each object lists its fields, and an unknown field is refused, so a misspelled field fails instead of being ignored.
- **Roles** are theme-book's own names in the `tb.` namespace (ADR 0001, Table 6), and a field that holds a role accepts only those 32 names, so a misspelled role (`tb.paeg`) is refused.
- **Tokens** are custom properties under the names their stylesheet gives them, `--` included.
- **A colour** is a CSS colour as the stylesheet resolves it, with every `var()` followed: `#1a1b26`, `oklch(0.98 0.01 90)`, `hsl(220 15% 20%)`. It is kept as written, so nothing is lost to a conversion.
- **Colours by mode** are an object with `light`, `dark` or both. A file may describe one mode only ([ADR 0002](../../adr/0002-either-polarity-can-be-the-base.md)); `modes` lists which it has.
- **A SHA-256** is the digest of a file's exact bytes, in 64 lowercase hex digits.

The schemas use only the JSON Schema keywords that parley-vous's checker evaluates (no `$ref`, `patternProperties` or `uniqueItems`), so theme-book checks these files with the same code that checks its output. Two rules the schemas cannot state are checked by the commands that read the files: every colour's modes are among the file's `modes`, and an extra pair names tokens the same file has.

## Dialect

A dialect says how one vocabulary's token names become roles. A user writes their own to bring a vocabulary theme-book does not ship; [`dialect.example.json`](../../../schemas/examples/dialect.example.json) is one, for a notes theme with Obsidian-style names.

| Field | Required | Holds |
| --- | --- | --- |
| `name` | Yes | The dialect's name: lowercase letters, digits and hyphens (`my-notes`) |
| `description` | No | What vocabulary it reads, for people |
| `modes` | Yes | Which rule blocks hold which mode: each entry is a `selector` as written (`.theme-dark`), an optional `media` query it must be inside (`(prefers-color-scheme: dark)`), and the `mode` |
| `detect` | No | Token names that identify the vocabulary: with no dialect named, `map` uses a shipped dialect when the stylesheet has every one of them |
| `names` | No | Exact token names and the role each fills (`"--text-normal": "tb.page.ink"`) |
| `patterns` | No | Name patterns, tried in order after `names`. `*` in `glob` matches one run of letters, digits and hyphens, and a `*` in `role` is replaced by what it matched: `--chart-*` to `tb.chart.*` |
| `extra_pairs` | No | Pairs to check beyond the model's own: an `ink` token or glob, a `surface` token and a `kind`, `text` or `non-text`. A glob `ink` adds the pair for every token it matches |

_Table 2. A dialect's fields._

## Token map

A token map is the record of applying dialects to one stylesheet. `map` writes it, a person or an agent reviews and edits it (approval), and `import` and `export` read it. [`token-map.example.json`](../../../schemas/examples/token-map.example.json) maps [`stylesheet.example.css`](../../../schemas/examples/stylesheet.example.css) with the example dialect.

| Field | Required | Holds |
| --- | --- | --- |
| `stylesheet` | Yes | `sha256`, the digest of the stylesheet's bytes, and optionally the `path` `map` was given (for people; never used to find the file). `import` and `export` refuse a stylesheet whose digest no longer matches |
| `dialects` | Yes | The dialects applied, in the order tried, each with its `name` and the `sha256` of its file. Empty when only the keyword ladder decided |
| `modes` | Yes | The modes the stylesheet has |
| `tokens` | Yes | Every custom property whose value resolves to a colour in at least one mode, in stylesheet order (below) |
| `extra_pairs` | Yes | Each extra pair, resolved to two tokens: `ink`, `surface`, `kind`, and `declared_by`, the dialect that declared it (absent for one added by hand) |

_Table 3. A token map's fields._

Each entry in `tokens` has four fields:

- **`name`**: the token.
- **`colors`**: its colour in each mode.
- **`role`**: the role it fills, or `null` for none.
- **`decided_by`**: what gave it that role:
  - `{ "kind": "dialect", "dialect": "my-notes", "rule": "--text-normal" }`: a dialect's `names` key or `patterns` glob;
  - `{ "kind": "keyword", "keyword": "background" }`: the keyword ladder;
  - `{ "kind": "edit" }`: a role set by hand during approval;
  - `{ "kind": "none" }`: no role.

A token with `role: null` is either unmapped, which `map` reports as `token.unmapped`, or carried only as an extra token because an extra pair names it. A token whose value never resolves to a colour is reported as `token.unresolved` and is not listed.

## Role file

A role file holds a theme's colours under theme-book's roles, which is all the commands that work on a theme read. [`role-file.example.json`](../../../schemas/examples/role-file.example.json) is what `import` will write from the example stylesheet and token map.

| Field | Required | Holds |
| --- | --- | --- |
| `made_from` | No | `stylesheet_sha256` and `token_map_sha256`, the digests of the files `import` read. `export` refuses either when it no longer matches. Absent from a role file theme-book built without a stylesheet |
| `modes` | Yes | The modes the file has colours for |
| `roles` | Yes | Each role the theme fills, with its colour in each mode. A role the stylesheet never filled is absent |
| `extra_tokens` | Yes | Tokens with no role that an extra pair needs, by their stylesheet names, each with its colour in each mode. Kept apart from the roles |
| `extra_pairs` | Yes | Pairs to check beyond the model's own: an `ink` and a `surface`, each `{ "role": "tb.page" }` or `{ "token": "--h1-color" }` but never both, and a `kind` |

_Table 4. A role file's fields._

The examples are one chain: the token map records the digests of the example stylesheet and dialect, and the role file records those of the stylesheet and token map, so a change to any of them is visible. `test/formats.test.ts` checks the chain, each example against its schema, and the refusals this page describes.
