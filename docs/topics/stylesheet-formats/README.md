# The stylesheet file formats

[ADR 0001](../../adr/0001-map-any-stylesheet-onto-theme-book-roles.md) brings any stylesheet into theme-book through three JSON files: a dialect, a token map and a role file. This page describes every field of each. Each format has a JSON Schema under [`schemas/`](../../../schemas), at version `1.0.0` and versioned on its own, and a valid example under [`schemas/examples/`](../../../schemas/examples). The words used here are defined in [`GLOSSARY.md`](../../../GLOSSARY.md).

`theme-book map` reads dialects and writes token maps ([the CLI reference](../cli/README.md#map-a-stylesheet-onto-roles)). Nothing reads a token map or a role file yet: `import` (flyingrobots/theme-book#49) and `export` (flyingrobots/theme-book#52) will.

| File | Says | Written by | Read by | Bound to |
| --- | --- | --- | --- | --- |
| Dialect | How one vocabulary's token names become roles | A person, an agent, or shipped with theme-book | `map` | Nothing: one dialect serves every stylesheet in its vocabulary |
| Token map | What each token in one stylesheet is: its colours, its role, what decided the role | `map`, then edited in approval | `import`, `export` | Its stylesheet, by SHA-256 |
| Role file | A theme's colours under theme-book's roles, per mode | `import`, and the commands that work on roles | Those commands, and `export` | Its stylesheet and token map, by SHA-256, when `import` wrote it |

_Table 1. The three formats. A dialect is reusable; a token map and a role file each belong to one stylesheet._

## Rules common to all three

- **`_schema`** names the file's format and version, `{ "id": "theme-book.token-map", "version": "1.0.0" }`, so a reader can check a file before trusting it.
- **No other fields.** Each object lists its fields, and an unknown field is refused, so a misspelled field fails instead of being ignored.
- **Roles** are theme-book's own names in the `tb.` namespace (ADR 0001, Table 6). Every field that holds a role accepts only those 32 names, so a misspelled role (`tb.paeg`) is refused; the one exception is a dialect pattern's role that contains `*`, which `map` checks after filling it in.
- **Tokens** are custom properties under the names their stylesheet gives them, `--` included. The formats accept names of ASCII letters, digits, `_` and `-` only; a token named with other characters (`--fond-clé`, or an escape) cannot be listed, and `map` reports it rather than renaming it.
- **Mode rules** say which rule blocks apply in which modes: a `selector` as written (`.theme-dark`), an optional `media` query the block must be inside (`(prefers-color-scheme: dark)`), and `applies_in`, the modes in which the block's declarations apply. A block in both modes is shared: shadcn's `:root` applies in light and in dark, where `.dark` overrides it. Obsidian's `.theme-light` and `.theme-dark` each apply in one mode, and neither inherits from the other, because only one of the two classes is ever on the page.
- **A colour** is a CSS colour as the stylesheet resolves it, with every `var()` followed: `#1a1b26`, `oklch(0.98 0.01 90)`, `hsl(220 15% 20%)`. It is kept as written, so nothing is lost to a conversion.
- **Colours by mode** are an object with `light`, `dark` or both. A file may describe one mode only ([ADR 0002](../../adr/0002-either-polarity-can-be-the-base.md)); `modes` lists which it has, each once.
- **A SHA-256** is the digest of a file's exact bytes, in 64 lowercase hex digits.

The schemas use only the JSON Schema keywords that parley-vous's checker evaluates (no `$ref`, `patternProperties`, `propertyNames` or `uniqueItems`), so theme-book checks these files with the same code that checks its output. A file that passes its schema can still break these rules, which the commands that read it check:

- Keys of a dialect's `names` and of a role file's `extra_tokens` are custom properties (`--text-normal`, not `text-normal`).
- Every colour's modes are among the file's `modes`. A token has a colour in exactly the modes it has `declarations` for, and each declaration points at a mode rule that applies in that mode.
- No token is listed twice in a token map.
- A `decided_by` that names a dialect, and an extra pair's `declared_by`, name a dialect in the token map's `dialects`.
- An extra pair names tokens the token map has, and a role-file pair side names a role in `roles` or a token in `extra_tokens`.
- A dialect pattern's role, once its `*` is filled in, is one of the roles.

## Dialect

A dialect says how one vocabulary's token names become roles. A user writes their own to bring a vocabulary theme-book does not ship; [`dialect.example.json`](../../../schemas/examples/dialect.example.json) is one, for a notes theme with Obsidian-style names.

| Field | Required | Holds |
| --- | --- | --- |
| `name` | Yes | The dialect's name: lowercase letters, digits and hyphens (`my-notes`) |
| `description` | No | What vocabulary it reads, for people |
| `modes` | No | The mode rules. A dialect may leave them out to sit in front of another: `map` uses the mode rules of the first dialect it was given that has them |
| `detect` | No | Token names that identify the vocabulary: with no dialect named, `map` uses a shipped dialect when the stylesheet has every one of them |
| `names` | No | Exact token names and the role each fills (`"--text-normal": "tb.page.ink"`) |
| `patterns` | No | Name patterns, tried in order after `names`. The `glob` has exactly one `*`, matching one run of letters, digits and underscores. The `role` is a role, or a role with exactly one `*` standing for a whole segment, replaced by what the glob matched: `--chart-*` to `tb.chart.*` |
| `extra_pairs` | No | Pairs to check beyond the model's own: an `ink` token or glob, a `surface` token and a `kind`, `text` or `non-text`. A glob `ink` adds the pair for every token it matches |

_Table 2. A dialect's fields._

## Token map

A token map is the record of applying dialects to one stylesheet. `map` writes it, a person or an agent reviews and edits it (approval), and `import` and `export` read it. [`token-map.example.json`](../../../schemas/examples/token-map.example.json) maps [`stylesheet.example.css`](../../../schemas/examples/stylesheet.example.css) with the example dialect.

| Field | Required | Holds |
| --- | --- | --- |
| `stylesheet` | Yes | `sha256`, the digest of the stylesheet's bytes, and optionally the `path` `map` was given (for people; never used to find the file). `import` and `export` refuse a stylesheet whose digest no longer matches |
| `dialects` | Yes | The dialects applied, in the order tried, each with its `name` and the `sha256` of its file. Empty when only the keyword ladder decided |
| `modes` | Yes | The modes the stylesheet has |
| `mode_rules` | Yes | The mode rules `map` applied: from the first dialect that has them, or theme-book's own defaults. Each token's `declarations` point into this list by position, so `export` finds the block it writes each mode's value into without reading a dialect |
| `tokens` | Yes | Every custom property whose value resolves to a colour in at least one mode, in stylesheet order (below) |
| `extra_pairs` | Yes | Each extra pair, resolved to two tokens: `ink`, `surface`, `kind`, and `declared_by`, the dialect that declared it (absent for one added by hand) |

_Table 3. A token map's fields._

Each entry in `tokens` has four fields:

- **`name`**: the token.
- **`colors`**: its colour in each mode.
- **`declarations`**: for each mode it has a colour in, the position in `mode_rules` of the rule whose block declares that colour. The same position in both modes is one declaration shared by both: in the example, `--text-on-accent` is declared once, in `body`, which applies in both modes, so `export` cannot change its dark colour without its light one, and reports such a fix instead of writing it.
- **`roles`**: the roles it fills, each with `decided_by`, what gave it that role:
  - `{ "kind": "dialect", "dialect": "my-notes", "rule": "--text-normal" }`: a dialect's `names` key or `patterns` glob;
  - `{ "kind": "keyword", "keyword": "background" }`: the keyword ladder;
  - `{ "kind": "edit" }`: a role set by hand during approval.

Most tokens fill one role. A token may fill two, such as an accent that is also the focus ring; it then holds the same colour in both, and `export` refuses a fix that would change one and not the other (ADR 0001, "Writing the result back"). A token with no roles is either unmapped, which `map` reports as `token.unmapped`, or carried only as an extra token because an extra pair names it. A token whose value never resolves to a colour is reported as `token.unresolved` and is not listed.

## Role file

A role file holds a theme's colours under theme-book's roles, which is all the commands that work on a theme read. [`role-file.example.json`](../../../schemas/examples/role-file.example.json) is what `import` will write from the example stylesheet and token map.

| Field | Required | Holds |
| --- | --- | --- |
| `sources` | No | `stylesheet_sha256` and `token_map_sha256`, the digests of the files the role file was made from. `import` writes it, and a command that writes a result role file from another copies it unchanged, so `export` can check a result against the stylesheet and token map it came from. `export` refuses either file when its digest no longer matches. Absent from a role file theme-book built without a stylesheet |
| `modes` | Yes | The modes the file has colours for |
| `roles` | Yes | Each role the theme fills, with its colour in each mode. A role the stylesheet never filled is absent |
| `extra_tokens` | Yes | Tokens with no role that an extra pair needs, by their stylesheet names, each with its colour in each mode. Kept apart from the roles |
| `extra_pairs` | Yes | Pairs to check beyond the model's own: an `ink` and a `surface`, each `{ "role": "tb.page" }` or `{ "token": "--h1-color" }` but never both, and a `kind` |

_Table 4. A role file's fields._

The examples are one chain: the token map records the digests of the example stylesheet and dialect, and the role file records those of the stylesheet and token map, so a change to any of them is visible. `test/formats.test.ts` checks the chain, each example against its schema, and the refusals this page describes.

## What approval may edit

Approval edits a token map's judgements: each token's `roles`, and the `extra_pairs`. Everything else (`stylesheet`, `dialects`, `modes`, `mode_rules`, and each token's `colors` and `declarations`) is `map`'s record of the stylesheet, and `import` checks it against the stylesheet rather than trusting it, so an edited colour is refused, not imported. To change a colour, change the stylesheet and run `map` again.

## Versions

Each format's version moves on its own. A change that every existing file still satisfies, such as a new optional field or a new role, is a minor version, and a reader accepts files of any earlier minor version of the same major version. A change that an existing file could fail, such as a new required field or a renamed one, is a new major version, which a reader may refuse.

