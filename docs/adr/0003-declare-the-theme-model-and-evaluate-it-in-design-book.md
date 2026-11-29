---
title: Declare the theme model and evaluate it in design-book
summary: theme-book's rules for building and checking a theme become one versioned declaration, compiled into design-book rules and read by the audit, so every colour is chosen by a declared rule and each rule can be explained.
type: decision
audience: maintainers of theme-book, and agents that build, derive or audit themes with it
visibility: public
status: accepted
authors: [James Ross, Claude Opus 5.5]
created: 2026-11-29T12:00:00-08:00
related: [0001-map-any-stylesheet-onto-theme-book-roles.md, 0002-either-polarity-can-be-the-base.md, ../topics/theme-model/README.md, ../topics/theme-survey/README.md, ../../GLOSSARY.md]
---

# Declare the theme model and evaluate it in design-book

theme-book will keep its theme model as one versioned declaration: the roles, the class of each role, how each class moves between modes, and the floors, hierarchy and distinctness a theme keeps, as written in [the theme model](../topics/theme-model/README.md). theme-book compiles the declaration into design-book rules, registering functions where design-book has no built-in, and the audit checks a theme against the same declaration. Today the model is split: the classic moods are design-book rules, the derived moods compute their colours in TypeScript and write fixed results into the book, and the audit's pair list is its own code. This is decided because the theme survey showed rules theme-book does not yet follow (fills keep their colour across modes, floors in both WCAG and APCA, hierarchy, colour-vision distinctness), and a rule kept in three places cannot be followed consistently or explained.

## Context

Three places hold parts of the model today. Table 1 shows what each holds and what it can explain.

| Where | What it holds | Can it say why a colour won? |
| --- | --- | --- |
| Classic moods, `src/books.ts` | Design-book rules: `minContrastWith`, `bestContrastWith`, `readableOn` over pools | Yes, through `book.inspect()` |
| Derived moods, `src/derived.ts` | TypeScript: `nearestPassing`, `darkOf` (one move for every accent, `tb.action` included), then `relativeTo(source, [L, C, H])` with the numbers already fixed | No: the book records the result, not the rule |
| The audit, `src/audit.ts` | The pairs to check (`inferAuditPairs`), their kinds and one measure per standard | Its own report only |

_Table 1. Where theme-book's model lives today._

The theme survey measured what designers do and found four rules none of the three places expresses: a fill keeps its colour across modes (Radix's step 9 is identical in 25 of 25 scales), contrast must hold in both measures (WCAG 2 and APCA rank dark and light themes in opposite orders), secondary colours read in order (comments below text in 96% or more of themes), and chart colours stay distinct under colour-vision deficiency (57 of 100 themes merge two). Each would have to be added in more than one place.

## Decision

The theme model is declared once and evaluated in design-book. Figure 1 shows the flow.

```mermaid
flowchart LR
  decl[theme model<br/>declaration] --> compile[compile]
  seeds[seeds or a role file] --> compile
  compile --> book[design-book book<br/>one rule per role]
  book --> theme[theme]
  decl --> audit[audit]
  theme --> audit
  audit --> report[floors, hierarchy,<br/>distinctness, profile]
```

_Figure 1. One declaration feeds both the build and the audit. The book holds a rule for every role, so `book.inspect()` explains any colour._

Table 2 says how each part of the model becomes design-book.

| Part of the model | In design-book |
| --- | --- |
| Roles and role classes | One token per role, its rule chosen by its class |
| Moves | A registered function, `move(source, { class, direction, settings })`, so the move is a rule in the book rather than a number written into it |
| Floors in both measures | A registered selector that keeps only candidates clearing both the WCAG ratio and the APCA Lc, since a design-book book measures contrast one way |
| Hierarchy | Selection constraints where they can be (`minContrastWith` with an upper bound set by the ink above), and audit advisories otherwise |
| Distinctness | A registered selector that rejects candidates which merge with another member under simulated deuteranopia or protanopia, and an audit check over the finished set |
| Profile | Measured by the audit from the finished theme; not a build rule |

_Table 2. The model in design-book. Registered functions take part in the dependency graph and in `inspect()` like the built-ins._

The declaration carries a version, as each preset's rules do today (`PRESET_RULES_VERSION`), and a recipe records it, so a theme can be rebuilt with the model it was made with.

## Considered options

| Option | For | Against |
| --- | --- | --- |
| Keep the model in code, add the survey's rules where each applies | No new format | Each rule written two or three times; the derived moods stay unexplainable |
| A model engine of theme-book's own | Full control | Rebuilds what design-book already does: rules, dependencies, re-resolution, explanations |
| Declare the model and compile it into design-book (chosen) | One source; every colour explained; the audit and the build cannot drift | A declaration format to design and version; registered functions to write and test |

_Table 3. The options considered._

## Consequences

The derived moods' TypeScript moves become registered design-book functions, and their recipes gain the model version. The audit reads its pairs, floors, hierarchy and distinctness from the declaration instead of `inferAuditPairs`, and checks both measures by default; a theme that passed one measure may now report a failure in the other, which is the change the survey argues for. The fill rule changes derived dark themes: `tb.action` keeps its light colour where it clears the dark floor, so every derived-mood golden that pins a moved action colour changes once, in the pull request that makes the move. design-book is AGPL-3.0-only, as theme-book already is, so nothing about licensing changes.

The open questions this decision leaves for the issues that implement it:

- The declaration's file format, and whether it is a fourth JSON Schema beside the dialect, token map and role file.
- The fitted settings for each class's move in each direction, which [#48](https://github.com/flyingrobots/theme-book/issues/48) measures.
- Whether the classic moods are rewritten as declarations or kept as they are and declared around.
