---
title: Map any stylesheet onto theme-book's roles, work on the roles, and map back
summary: How theme-book reads a CSS file whose tokens are not shadcn's, through a mapping a person approves, so every command can work on it and write the result back in the file's own tokens.
type: decision
audience: maintainers of theme-book, and agents that run it on other people's themes
visibility: public
status: accepted
authors: [James Ross, Claude Opus 5.5]
created: 2026-11-28T17:12:07-08:00
related: [../topics/cli/README.md, ../topics/contrast-auditing/README.md]
---

# Map any stylesheet onto theme-book's roles, work on the roles, and map back

theme-book will read a stylesheet in any token vocabulary by mapping its tokens onto theme-book's own internal roles, named in a `tb.` namespace (`tb.page`, `tb.page.ink`, …) that belongs to no outside vocabulary. It works on those roles, then maps the result back onto the file's own tokens. The mapping is a file that a person or an agent approves before anything uses it, and each stage is its own command that reads and writes files bound to one another by their SHA-256. This is decided so that theme-book works on any theme, not only shadcn's, without guessing what a token means and without a prompt that would break its output contract.

> [!NOTE]
> Agent-written on 2026-11-28 from the owner's design in conversation, and accepted by the owner the same day with one change: the internal roles take their own `tb.` names instead of shadcn's. Amended the same day to the vocabulary of [GLOSSARY.md](../../GLOSSARY.md): mapping rules are dialects, the approved map is a token map, the canonical file is a role file, `remap` and `unmap` are `import` and `export`, input files are given with `--source`, and chart roles are `tb.chart.N`.

## Context

theme-book's audit understands only shadcn's tokens, so on any other theme it measures nothing and says only that it could not check anything. On 2026-11-28, `theme-book audit` on the Obsidian theme Owl Coral (from the School vault) reported 0 pairs, status `incomplete`, exit `5`, although the file holds a full light and dark palette. Table 1 shows the three places where the shadcn vocabulary is built into `src/audit.ts`.

| Where | What is fixed to shadcn | Effect on Owl Coral |
| --- | --- | --- |
| Mode selectors (`src/audit.ts:508-555`) | Only `:root`, `html` and `.dark` hold modes | `.theme-light` and `.theme-dark` are not modes, so no token is read at all |
| A name filter (`src/audit.ts:466`) | A token is kept only if its name contains a word such as `background`, `foreground`, `primary` or `muted` | `--text-normal` and `--h2-color` would be dropped even if read; `--background-primary` and `--text-muted` would pass only because their names happen to contain `background` and `muted` |
| The pair list (`inferAuditPairs`, `src/audit.ts:889`) | The pairs checked are shadcn's (`foreground` on `background`, `card-foreground` on `card`, …) | Obsidian's sidebar, code-block and heading pairs have no place to go |

_Table 1. Where the audit assumes shadcn. Any one of the three is enough to make a non-shadcn theme invisible to it._

The same assumption limits every other command: `--fix` repairs only shadcn tokens, and nothing can rebuild a non-shadcn theme from its own colours.

## Decision

theme-book adds a mapping layer between a stylesheet and its engine, run as five stages. Figure 1 shows them, and Table 2 says what each one reads and writes.

```mermaid
flowchart LR
  css[in.css] --> map[1. map]
  dialect[dialects<br/>yours or shipped] --> map
  map --> proposed[in.map.json<br/>proposed]
  proposed --> approve[2. approve<br/>review and edit]
  approve --> approved[in.map.json<br/>approved]
  css --> import[3. import]
  approved --> import
  import --> roles[in.roles.json]
  roles --> work[4. work<br/>audit, fix, theme, …]
  work --> result[result.roles.json]
  css --> export[5. export]
  approved --> export
  result --> export
  export --> out[new CSS<br/>and a change table]
```

_Figure 1. The five stages. The token map is made once, approved once, and used twice: to import the colours and to export the result back into the stylesheet._

| Stage | Command | Reads | Writes |
| --- | --- | --- | --- |
| 1. Map | `theme-book map in.css [--dialect <name or path>]…` | The CSS, and any dialects named | `in.map.json`, the token map: every token found, its colour in each mode, its proposed role, what decided the role, and the CSS's SHA-256 |
| 2. Approve | None. A person or an agent reviews the token map and edits it | `in.map.json` | `in.map.json`, approved |
| 3. Import | `theme-book import in.css --map in.map.json` | The CSS and the approved token map | `in.roles.json`, the role file: the colours under theme-book's `tb.` role names, per mode, the extra pairs with the colours of their tokens (below), with the SHA-256s of the CSS and the token map |
| 4. Work | The existing commands, given a role file: `audit`, `audit --fix`, `theme --source`, and later ones | `in.roles.json` | A new role file, or a report |
| 5. Export | `theme-book export in.css --map in.map.json --source <result>.roles.json` | The CSS, the approved token map and a result role file | A table of every changed token (its name in the CSS, old value, new value) and the CSS with only those values replaced |

_Table 2. What each stage reads and writes. Each stage's output is the next stage's input, so any stage can be rerun, inspected or replaced on its own._

The pipeline makes theme-book's engine independent of any one vocabulary: the engine only ever sees theme-book's roles, and the token map decides how a file's tokens become those roles.

### Dialects and token maps

A mapping comes in two kinds, and keeping them apart is what lets a user bring their own. A dialect is reusable and says how a vocabulary's names become roles; a token map belongs to one stylesheet and says what its tokens are. Table 3 sets them side by side.

| | Dialect | Token map |
| --- | --- | --- |
| Says | How token names become roles: exact names (`--text-normal` is `tb.page.ink`), patterns (`--background-*`), which selectors are which mode (`.theme-dark` is dark), and any pairs to check beyond the model's own (`--text-*` on `--background-secondary`) | What each token in one file is: its colour in each mode, its role, and which rule decided it |
| Bound to a file | No. One dialect serves every stylesheet in its vocabulary | Yes, by the SHA-256 of the CSS it describes |
| Written by | The user, an agent, or shipped with theme-book (`shadcn`, `obsidian`, …) | `theme-book map`, then edited in approval |
| Read by | `map` | `import` and `export` |

_Table 3. A dialect against a token map. A user's custom mapping is a dialect of their own; the token map is the record of applying dialects to one stylesheet._

`map` decides each token's role in a fixed order: the dialects named with `--dialect`, in the order given, so a user's own dialect named first wins over a shipped one after it; with none named, the shipped dialect detected from the token names; then a fixed ladder of name keywords (`bg`, `background` and `surface` for a surface; `text`, `fg`, `foreground` and `ink` for the ink on one; `accent`; `link`), and anything left is unmapped. A user may also write a token map by hand; `import` checks it against its schema and the CSS's SHA-256 exactly as it checks a generated one.

### Extra pairs travel with the colours

A pair that a dialect declares beyond the model's own must reach the work stage, which reads only the role file, so the token map and the role file both carry it. `map` resolves each declared pair to the two tokens it names and records it in the token map, where approval can see and edit it like any role. `import` writes each such pair into the role file with its kind (text or non-text) and the colour of each side in each mode. A side that has a `tb.` role is named by its role; a side that has none (an Obsidian heading colour, say) is carried as an extra token under its own name in the CSS, with its colour, in a section of the role file kept apart from the `tb.` roles. Stage 4 checks extra pairs like the model's own, and a fix to an extra token travels back through `export` exactly as a fix to a role does.

No pair a dialect declares is lost between `map` and the work stage, and no token without a role is forced into one.

### Determinism, and where an agent comes in

Every stage is deterministic: the same CSS and the same dialects always give the same token map, and the same token map and role file always give the same CSS. Parsing the CSS, finding its mode blocks and resolving `var()` chains to colours follow fixed rules, most of which the audit already has. Choosing a role from a token's name is deterministic too, because the dialects and the keyword ladder are data applied in a fixed order. What no rule can do is know the role of a token whose name says nothing, such as `--c1` or `--brand-2`. Such a token is reported as unmapped, never guessed. An agent, or a person, gives it a role by editing the token map during approval, where the edit is visible and recorded.

The tool stays deterministic, and judgement enters only as a visible edit to a file a person approves.

### Approval without a prompt

Approval is passing the reviewed token map to the next command, not answering a prompt. theme-book's output contract (see [the CLI reference](../topics/cli/README.md)) forbids output that changes with whether a terminal is attached, and a prompt would hang an agent. Instead each file records the SHA-256 of what it was made from, and each command refuses inputs that no longer match, as Table 4 shows.

| Command | Refuses when |
| --- | --- |
| `import` | The CSS's SHA-256 is not the one the token map records: the file changed after the token map was made |
| `export` | The CSS or the token map is not the one the role file records: either changed after `import` |

_Table 4. What the recorded hashes refuse. No output can come from a token map nobody approved, or be written onto a stylesheet that changed underneath it._

This is the same binding `--book-sha256` already gives a book extension.

### What each stage reports

Every stage writes Parley-vous JSON Lines like the rest of the CLI, with `--human` for prose, and its problems are typed so an agent can act on them. Stage 1 refuses an input it cannot use and warns about what it could not map, and stage 3 refuses a token map that would put two colours in one role, as Table 5 lists.

| Code | Kind | When |
| --- | --- | --- |
| `input.not_found` | Error, exit `2` | The path names no file |
| `input.not_css` | Error, exit `2` | The file is not CSS |
| `input.no_tokens` | Error, exit `2` | The file holds no custom property with a colour value |
| `block.unmapped` | Warning | A block that declares colour tokens but that no mode rule matches, so its tokens are not read (added in flyingrobots/theme-book#69) |
| `token.unmapped` | Warning | A token in the file that no dialect or keyword gave a role |
| `role.unfilled` | Warning | A role theme-book's model needs that no token in the file fills |
| `role.conflict` | Error at `import`, exit `3` | Two tokens fill one role with different colours in the same mode; the token map must give one of them another role or carry it as an extra token |
| `token.unresolved` | Warning | A token whose value does not resolve to a colour (an unresolved or cyclic `var()`, or not a colour at all) |

_Table 5. The typed errors and warnings of stages 1 and 3. Too many tokens and too few both warn, by name, rather than failing; a role that would hold two colours at once fails before any work is done._

The three `input.*` errors exit `2`, not `3` as this table first said, because Parley-vous spec §3.4 keeps `3` for a run that never reached its bootstrap line, and `map` finds these after it (amended in flyingrobots/theme-book#69).

The codes are part of the contract: each is in the schema of the line that carries it.

### Writing the result back

`export` changes values and nothing else, and only the values the work stage changed. It compares the result with the role file `import` wrote and writes a token only when its role's colour, or its own colour as an extra token, differs; an unchanged result gives back the stylesheet byte for byte. It keeps the stylesheet's comments, order, selectors and every token the token map does not cover. Several tokens may fill one role only when they hold the same colour in each mode (anything else is refused at `import` as `role.conflict`), so a changed role writes its one new value to each of them, and the token map names which tokens those are. A role the result has but the input never had (`tb.chart.5` in a theme without charts) is reported and not added to the CSS. A fix that would change a token which also fills another role is reported, not written, because export cannot change one meaning of a shared token without the other.

The stylesheet that comes back is the one that went in, with only the values of mapped tokens changed.

### theme-book's roles

The model the engine works on is a set of internal roles with names of theme-book's own, in a `tb.` namespace, and the pairs between them. The names are deliberately not shadcn's, although the set began as shadcn's: an internal role must never be mistaken for a token in any stylesheet, shadcn's included, and the model must be free to grow roles that shadcn lacks. A dotted name such as `tb.page.ink` cannot be a CSS custom property, so it is plain in any file, log or report that it is theme-book's internal name. Each surface role has a matching `.ink` role for the text on it, and the pairs follow from that. Table 6 lists the roles with the shadcn token the shipped `shadcn` dialect maps to each.

| Role | What it is | `shadcn` dialect |
| --- | --- | --- |
| `tb.page`, `tb.page.ink` | The page and its body text | `--background`, `--foreground` |
| `tb.raised`, `tb.raised.ink` | A raised surface, such as a card, and its text | `--card`, `--card-foreground` |
| `tb.overlay`, `tb.overlay.ink` | A surface floating over the page, such as a popover, and its text | `--popover`, `--popover-foreground` |
| `tb.action`, `tb.action.ink` | The main action colour and the text on it | `--primary`, `--primary-foreground` |
| `tb.action.quiet`, `tb.action.quiet.ink` | A secondary action and the text on it | `--secondary`, `--secondary-foreground` |
| `tb.subtle`, `tb.subtle.ink` | A muted surface, and muted text (also checked on `tb.page`) | `--muted`, `--muted-foreground` |
| `tb.highlight`, `tb.highlight.ink` | A highlighted surface, such as a hovered item, and its text | `--accent`, `--accent-foreground` |
| `tb.danger`, `tb.danger.ink` | A destructive action and the text on it | `--destructive`, `--destructive-foreground` |
| `tb.edge`, `tb.edge.field`, `tb.focus` | Borders, input borders and the focus ring | `--border`, `--input`, `--ring` |
| `tb.chart.1` … `tb.chart.5` | Chart colours | `--chart-1` … `--chart-5` |
| `tb.side`, `tb.side.ink`, and `tb.side.action`, `tb.side.highlight`, `tb.side.edge`, `tb.side.focus` with their `.ink` roles where they have text | A side panel and its own surfaces | `--sidebar`, `--sidebar-foreground`, `--sidebar-primary`, `--sidebar-accent`, `--sidebar-border`, `--sidebar-ring` and their `-foreground` tokens |

_Table 6. theme-book's internal roles and the `shadcn` dialect. The set starts as shadcn's, under names that tie it to no vocabulary; shadcn becomes one dialect among others._

Other vocabularies have surfaces this set does not cover yet (Obsidian's code blocks and six heading colours), so a dialect may declare extra pairs to check, and the model may grow `tb.` roles for them; adding a role never renames one. Today's audit, `--fix` and `theme` become the engine behind stage 4, working on `tb.` roles, rather than features of one vocabulary, and their shadcn output becomes the `shadcn` dialect mapping those roles back.

## Considered options

Four shapes were considered. Table 7 compares them.

| Option | For | Against |
| --- | --- | --- |
| Teach the audit each vocabulary's names directly | Small first step; no new files | Every command learns every vocabulary; a user cannot add one; the engine stays tied to names |
| One interactive command that shows the token map and asks | One run, easy to try | A prompt breaks the output contract and hangs agents; the decision is not recorded anywhere |
| Let an agent map every token | Handles any naming | Not deterministic: the same file can map two ways; no reviewable record |
| A mapping layer with separate stages and approved files (chosen) | Deterministic; a user's dialects and shipped ones alike; every command works on any vocabulary; approval is an auditable file | More commands and two file formats to keep as contracts |

_Table 7. The options considered. The chosen shape costs more files but is the only one that is deterministic, reviewable and open to vocabularies theme-book does not ship._

The cost of the chosen option is real but fixed: two file formats and five stages, against a mapping problem that would otherwise grow inside every command.

## Consequences

The decision changes what the CLI is made of, and several things follow from it. The token map and the role file are contracts: each gets a published JSON Schema, versioned on its own, listed by `theme-book --schema`. Today's shadcn-only paths in `src/audit.ts` become the `shadcn` dialect and are tested as one, and the engine's code names roles only by their `tb.` names. Every stage-4 command must accept a role file, which `audit` largely does already through theme-book JSON. The first other dialect is Obsidian, with Owl Coral as its first test. What stage 4 does with a theme (repair failing pairs, regenerate from the palette, both) is decided by the command run there, not by the pipeline.

The open questions this decision leaves for the issues that implement it:

- Whether `export` may also take stage 4's output directly, without writing a role file in between.
- The exact keyword ladder, and how a dialect is detected from a file.
- Which `tb.` roles to add for vocabularies such as Obsidian's.

Once accepted, the stages, the two file formats and the Obsidian dialect become their own issues, filed as a Taskalisk task graph.
