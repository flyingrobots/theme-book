---
title: Map any stylesheet onto theme-book's roles, work on the roles, and map back
summary: How theme-book reads a CSS file whose tokens are not shadcn's, through a mapping a person approves, so every command can work on it and write the result back in the file's own tokens.
type: decision
audience: maintainers of theme-book, and agents that run it on other people's themes
visibility: public
status: draft
authors: [James Ross, Claude Opus 5.5]
created: 2026-11-28T17:12:07-08:00
related: [../topics/cli/README.md, ../topics/contrast-auditing/README.md]
---

# Map any stylesheet onto theme-book's roles, work on the roles, and map back

theme-book will read a stylesheet in any token vocabulary by mapping its tokens onto theme-book's own roles, which are named as shadcn names them. It works on those roles, then maps the result back onto the file's own tokens. The mapping is a file that a person or an agent approves before anything uses it, and each stage is its own command that reads and writes files bound to one another by their SHA-256. This is decided so that theme-book works on any theme, not only shadcn's, without guessing what a token means and without a prompt that would break its output contract.

> [!NOTE]
> Agent-written on 2026-11-28 for the owner's approval, from the owner's design in conversation. Not yet reviewed by a human.

## Context

theme-book's audit understands only shadcn's tokens, so on any other theme it measures nothing and says only that it could not check anything. On 2026-11-28, `theme-book audit` on the Obsidian theme Owl Coral (from the School vault) reported 0 pairs, status `incomplete`, exit `5`, although the file holds a full light and dark palette. Table 1 shows the three places where the shadcn vocabulary is built into `src/audit.ts`.

| Where | What is fixed to shadcn | Effect on Owl Coral |
| --- | --- | --- |
| Mode selectors (`src/audit.ts:508-555`) | Only `:root`, `html` and `.dark` hold modes | `.theme-light` and `.theme-dark` are not modes, so no token is read at all |
| A name filter (`src/audit.ts:466`) | A token must be named like `background`, `foreground`, `primary`, `muted` and so on | `--text-normal` and `--background-primary` would be dropped even if read |
| The pair list (`inferAuditPairs`, `src/audit.ts:889`) | The pairs checked are shadcn's (`foreground` on `background`, `card-foreground` on `card`, …) | Obsidian's sidebar, code-block and heading pairs have no place to go |

_Table 1. Where the audit assumes shadcn. Any one of the three is enough to make a non-shadcn theme invisible to it._

The same assumption limits every other command: `--fix` repairs only shadcn tokens, and nothing can rebuild a non-shadcn theme from its own colours.

## Decision

theme-book adds a mapping layer between a stylesheet and its engine, run as five stages. Figure 1 shows them, and Table 2 says what each one reads and writes.

```mermaid
flowchart LR
  css[in.css] --> map[1. map]
  rules[mapping rules<br/>yours or shipped] --> map
  map --> proposed[in.map.json<br/>proposed]
  proposed --> approve[2. approve<br/>review and edit]
  approve --> approved[in.map.json<br/>approved]
  css --> remap[3. remap]
  approved --> remap
  remap --> canonical[in.canonical.json]
  canonical --> work[4. work<br/>audit, fix, theme, …]
  work --> result[result.canonical.json]
  css --> unmap[5. unmap]
  approved --> unmap
  result --> unmap
  unmap --> out[new CSS<br/>and a change table]
```

_Figure 1. The five stages. The mapping is made once, approved once, and used twice: to map the colours in and to map the result back out._

| Stage | Command | Reads | Writes |
| --- | --- | --- | --- |
| 1. Map | `theme-book map in.css [--rules <file>] [--dialect <name>]` | The CSS, and any mapping rules | `in.map.json`: every token found, its colour in each mode, its proposed role, what decided the role, and the CSS's SHA-256 |
| 2. Approve | None. A person or an agent reviews the map and edits it | `in.map.json` | `in.map.json`, approved |
| 3. Remap | `theme-book remap in.css --map in.map.json` | The CSS and the approved map | `in.canonical.json`: the colours under theme-book's role names, per mode, with the SHA-256s of the CSS and the map |
| 4. Work | The existing commands, given a canonical file: `audit`, `audit --fix`, `theme --from`, and later ones | `in.canonical.json` | A new canonical file, or a report |
| 5. Unmap | `theme-book unmap in.css --map in.map.json --from <result>.canonical.json` | The CSS, the approved map and a canonical result | A table of every changed token (its name in the CSS, old value, new value) and the CSS with only those values replaced |

_Table 2. What each stage reads and writes. Each stage's output is the next stage's input, so any stage can be rerun, inspected or replaced on its own._

The pipeline makes theme-book's engine independent of any one vocabulary: the engine only ever sees theme-book's roles, and the mapping decides how a file's tokens become those roles.

### Two kinds of mapping file

A mapping comes in two kinds, and keeping them apart is what lets a user bring their own. Mapping rules are reusable and say how names become roles; an approved map belongs to one file and says what this file's tokens are. Table 3 sets them side by side.

| | Mapping rules | Approved map |
| --- | --- | --- |
| Says | How token names become roles: exact names (`--text-normal` is `foreground`), patterns (`--background-*`), which selectors are which mode (`.theme-dark` is dark), and any pairs to check beyond the model's own (`--text-*` on `--background-secondary`) | What each token in one file is: its colour in each mode, its role, and which rule decided it |
| Bound to a file | No. One rules file serves every theme of a kind | Yes, by the SHA-256 of the CSS it describes |
| Written by | The user, an agent, or shipped with theme-book (`shadcn`, `obsidian`, …) | `theme-book map`, then edited in approval |
| Read by | `map` | `remap` and `unmap` |

_Table 3. Mapping rules against an approved map. A user's custom mapping is a rules file; the approved map is the record of applying it to one stylesheet._

`map` decides each token's role in a fixed order: the user's rules first, then a shipped dialect (named with `--dialect`, or detected from the token names), then a fixed ladder of name keywords (`bg`, `background` and `surface` for a background; `text`, `fg`, `foreground` and `ink` for text; `accent`; `link`), and anything left is unmapped. A user may also write an approved map by hand; `remap` checks it against its schema and the CSS's SHA-256 exactly as it checks a generated one.

### Determinism, and where an agent comes in

Every stage is deterministic: the same CSS and the same rules always give the same map, and the same map and canonical result always give the same CSS. Parsing the CSS, finding its mode blocks and resolving `var()` chains to colours follow fixed rules, most of which the audit already has. Choosing a role from a token's name is deterministic too, because the rules, the dialects and the keyword ladder are data applied in a fixed order. What no rule can do is know the role of a token whose name says nothing, such as `--c1` or `--brand-2`. Such a token is reported as unmapped, never guessed. An agent, or a person, gives it a role by editing the map during approval, where the edit is visible and recorded.

The tool stays deterministic, and judgement enters only as a visible edit to a file a person approves.

### Approval without a prompt

Approval is passing the reviewed map to the next command, not answering a prompt. theme-book's output contract (`~/.agents/CLI_OUTPUT.md`) forbids output that changes with whether a terminal is attached, and a prompt would hang an agent. Instead each file records the SHA-256 of what it was made from, and each command refuses inputs that no longer match, as Table 4 shows.

| Command | Refuses when |
| --- | --- |
| `remap` | The CSS's SHA-256 is not the one the map records: the file changed after the map was made |
| `unmap` | The CSS or the map is not the one the canonical result records: either changed after `remap` |

_Table 4. What the recorded hashes refuse. No output can come from a map nobody approved, or be written onto a stylesheet that changed underneath it._

This is the same binding `--book-sha256` already gives a book extension.

### What each stage reports

Every stage writes Parley-vous JSON Lines like the rest of the CLI, with `--human` for prose, and its problems are typed so an agent can act on them. Stage 1 refuses an input it cannot use, and warns about what it could not map, as Table 5 lists.

| Code | Kind | When |
| --- | --- | --- |
| `input.not_found` | Error, exit `3` | The path names no file |
| `input.not_css` | Error, exit `3` | The file is not CSS |
| `input.no_tokens` | Error, exit `3` | The file holds no custom property with a colour value |
| `token.unmapped` | Warning | A token in the file that no rule, dialect or keyword gave a role |
| `role.unfilled` | Warning | A role theme-book's model needs that no token in the file fills |
| `token.unresolved` | Warning | A token whose value does not resolve to a colour (an unresolved or cyclic `var()`, or not a colour at all) |

_Table 5. Stage 1's typed errors and warnings. Too many tokens and too few both warn, by name, rather than failing._

The codes are part of the contract: each is in the schema of the line that carries it.

### Writing the result back

`unmap` changes values and nothing else. It keeps the stylesheet's comments, order, selectors and every token the map does not cover. A role that several tokens fill writes the same value to each of them, and the map names which tokens those are. A role the result has but the input never had (shadcn's `--chart-5` in a theme without charts) is reported and not added to the CSS. A fix that would change a token which also fills another role is reported, not written, because the reverse mapping cannot change one meaning of a shared token without the other.

The stylesheet that comes back is the one that went in, with only the mapped values changed.

### theme-book's roles

The model the engine works on is theme-book's roles and the pairs between them, not shadcn's exact token list. The roles keep shadcn's names (`background`, `foreground`, `primary`, `muted-foreground`, …), and the shipped `shadcn` dialect maps a shadcn file onto them one to one, so today's behaviour is that dialect. Other vocabularies have surfaces shadcn does not (Obsidian's sidebar, code blocks and six heading colours), so mapping rules may declare extra pairs to check, and the model may grow roles for them. Today's audit, `--fix` and `theme` become the engine behind stage 4 rather than features of one vocabulary.

## Considered options

Four shapes were considered. Table 6 compares them.

| Option | For | Against |
| --- | --- | --- |
| Teach the audit each vocabulary's names directly | Small first step; no new files | Every command learns every vocabulary; a user cannot add one; the engine stays tied to names |
| One interactive command that shows the map and asks | One run, easy to try | A prompt breaks the output contract and hangs agents; the decision is not recorded anywhere |
| Let an agent map every token | Handles any naming | Not deterministic: the same file can map two ways; no reviewable record |
| A mapping layer with separate stages and approved files (chosen) | Deterministic; user rules and shipped dialects alike; every command works on any vocabulary; approval is an auditable file | More commands and two file formats to keep as contracts |

_Table 6. The options considered. The chosen shape costs more files but is the only one that is deterministic, reviewable and open to vocabularies theme-book does not ship._

The cost of the chosen option is real but fixed: two file formats and five stages, against a mapping problem that would otherwise grow inside every command.

## Consequences

The decision changes what the CLI is made of, and several things follow from it. The approved map and the canonical file are contracts: each gets a published JSON Schema, versioned on its own, listed by `theme-book --schema`. Today's shadcn-only paths in `src/audit.ts` become the `shadcn` dialect and are tested as one. Every stage-4 command must accept a canonical file, which `audit` largely does already through theme-book JSON. The first other dialect is Obsidian, with Owl Coral as its first test. What stage 4 does with a theme (repair failing pairs, regenerate from the palette, both) is decided by the command run there, not by the pipeline.

The open questions this decision leaves for the issues that implement it:

- Whether `unmap` may also take stage 4's output directly, without writing a canonical file in between.
- The exact keyword ladder, and how a dialect is detected from a file.
- How far theme-book's roles grow beyond shadcn's for vocabularies such as Obsidian's.

Once accepted, the stages, the two file formats and the Obsidian dialect become their own issues, filed as a Taskalisk task graph.
