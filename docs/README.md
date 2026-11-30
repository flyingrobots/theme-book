# theme-book documentation

The documentation spine. Every durable page is routed from here.

Living references describe behavior that exists on `main`. They are kept current rather than
archived; git history is the archive.

| Page | Job |
| --- | --- |
| [Documentation standards](DOCUMENTATION_STANDARDS.md) | How pages in this corpus are written and maintained |
| [The theme-book CLI](topics/cli/README.md) | Install, every command and option, extensions, design decisions, the audit contract and exit codes |
| [Contrast auditing](topics/contrast-auditing/README.md) | What `theme-book audit` checks, which standard to ask for, and how to read the result |
| [Contrast auditing test plan](topics/contrast-auditing/test-plan.md) | Requirements and evidence for the above |
| [Derived moods](topics/derived-moods/README.md) | How `corporate` and `freak` build light and dark from one palette, and how the rules were fitted to famous themes |
| [The stylesheet file formats](topics/stylesheet-formats/README.md) | The dialect, token map and role file that bring any stylesheet into theme-book (ADR 0001): every field, with schemas and examples |
| [The theme survey](topics/theme-survey/README.md) | Real themes measured one mode at a time: the rules designers keep, and how designed light and dark pairs move by role |
| [The theme model](topics/theme-model/README.md) | The declared rules every theme is built and checked by: role classes, moves between modes, floors in WCAG and APCA, hierarchy and distinctness, each with its evidence and status |
| [ADR 0001: map any stylesheet onto theme-book's roles](adr/0001-map-any-stylesheet-onto-theme-book-roles.md) | The decision to read any stylesheet through an approved mapping onto internal `tb.` roles, work on the roles, and map the result back |
| [ADR 0002: either polarity can be the base of a theme](adr/0002-either-polarity-can-be-the-base.md) | The decision to build a theme from a dark base as well as a light one, with rules of their own for each direction |
| [ADR 0003: declare the theme model and evaluate it in design-book](adr/0003-declare-the-theme-model-and-evaluate-it-in-design-book.md) | One versioned declaration of the theme model, compiled into design-book rules and read by the audit |

## Elsewhere in the repository

| Location | Job |
| --- | --- |
| [`README.md`](../README.md) | Front door: what theme-book is, install, first look |
| [`GLOSSARY.md`](../GLOSSARY.md) | The project's vocabulary: one term for each concept, and the words to avoid |
| [`CHANGELOG.md`](../CHANGELOG.md) | Release-visible history of the CLI and library |
| [`RELEASE.md`](../RELEASE.md) | Release runbook |
| [`CONTRIBUTING.md`](../CONTRIBUTING.md) | How work is done here: delivery loop, pull request flow, local gate, changelogs |
| [`AGENTS.md`](../AGENTS.md) | Working agreement for agents: what is specific to theme-book |
| [`skills/theme-book/SKILL.md`](../skills/theme-book/SKILL.md) | The agent-facing skill |
| [`skills/theme-book/CHANGELOG.md`](../skills/theme-book/CHANGELOG.md) | History of the skill's guidance |

Do not create empty placeholder directories. Add a page when it has a real reader job.
