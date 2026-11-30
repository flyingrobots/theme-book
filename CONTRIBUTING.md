# Contributing to theme-book

Work here follows one loop: an issue from a template, a draft pull request before any code, failing tests pushed before the code that fixes them, and a merge when CI is green and no review thread is open. This page states that loop and the rules around it, so a contributor needs nothing outside this repository. [`AGENTS.md`](AGENTS.md) holds the same rules for agents, and [`GLOSSARY.md`](GLOSSARY.md) holds the vocabulary.

## The delivery loop

Every change, however small, takes the five steps in Table 1 in order. A fix small enough to skip a step still keeps the shape: a clear claim, evidence, the change, and honest documentation.

| Step | What you do | Done when |
| --- | --- | --- |
| 1. Issue | Open an issue from one of the templates in [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/): Bug, Feature, Research, Spike, Decision, Investigation or Task. Fill in Acceptance, Test plan and Definition of Done, or write `not applicable, because ...`. | The issue says how anyone can tell the work is finished |
| 2. Draft pull request | Open a draft pull request when work starts, before any code. A branch with one docs-only commit is enough. Start its body with `Closes flyingrobots/theme-book#N` and say what kind of change it is: feature, bug fix, research or docs. | The draft exists and names its issue |
| 3. Red, then green | Write the smallest tests that fail because the behaviour is missing, run them, and commit them on their own. Push, and comment on the pull request with the failing command and its output. Then make them pass in a later commit. | The red commit fails for the right reason, and the green commit passes |
| 4. Undraft | Mark the pull request ready only when every Acceptance box is met and CI is green on your head commit. | Each Acceptance item points to a test, a command or an output in the pull request |
| 5. Merge | A maintainer merges when CI is green on the exact head and no review thread is open or unanswered. | The merge gate holds |

_Table 1. The delivery loop. Each step has a visible product, so a reviewer can check the order from the pull request alone._

Three rules keep the loop honest:

- Never weaken, skip or delete a test to make it pass. Fix the code, or say the test looks wrong.
- Say only what happened. If tests and code went into one commit, write "no red run" instead of claiming one.
- Documentation and research issues have no red step, because there is no behaviour to fail.

When the repository typechecks on commit, a test that imports a module that does not exist yet cannot be committed. Add the module with its real exported names and bodies that throw `not implemented`. The tests then compile, run and fail on behaviour, which is the red commit.

The loop gives a reviewer the order of events: the issue states the claim, the draft shows the work started first, the red commit proves the test can fail, and the green commit shows it now passes.

## The local gate

Run both commands before you push. CI (job `test` in [`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the same two, then a smoke check of the CLI. There is no lint step.

```bash
bun install --frozen-lockfile
bun run typecheck
bun test
```

_Listing 1. The local gate. Both commands must pass; CI refuses a pull request where either fails._

A change to theme output or to the audit also needs a check against a real theme. Run the CLI from your checkout and read the result:

```bash
bun src/cli.ts audit path/to/tokens.css --standard wcag-aaa
```

_Listing 2. The check for theme output or audit changes. It runs the code in your checkout, not an installed copy._

Never judge a contrast ratio by eye or invent a hex pair when the tool can compute and verify one. Audit with WCAG for conformance and read the APCA numbers for the truth, never one alone. A colour outside the display gamut is a defect: gamut-map it with `clampChroma`, which keeps hue and lightness and reduces only chroma. [Contrast auditing](docs/topics/contrast-auditing/README.md) explains why.

The gate guards the code, and the next section guards what you see when you try it.

## The install trap

The installed `theme-book` command does not run from your checkout. `./install.sh` stages an isolated runtime into `~/.theme-book/` and links `~/.local/bin/theme-book` at it, so editing `src/` changes nothing for that command until you reinstall. While you work, run the CLI from the checkout with `bun src/cli.ts ...`. Run `./install.sh` only after a release, so the live copy matches a tag. [`RELEASE.md`](RELEASE.md) has the steps.

## Two changelogs

The repository keeps two changelogs, because the skill is copied into agent hubs as a standalone directory and a reader of the installed skill cannot see the root changelog.

| Changelog | Records | Update it when |
| --- | --- | --- |
| [`CHANGELOG.md`](CHANGELOG.md) | The CLI and library | A change alters what a user of the CLI or library sees |
| [`skills/theme-book/CHANGELOG.md`](skills/theme-book/CHANGELOG.md) | The skill's guidance to agents | A change alters what the skill tells an agent to do |

_Table 2. The two changelogs. Add an entry under `## Unreleased` in the same pull request as the change._

A change that touches neither, such as this page, needs no entry. Say so in the issue's Docs and changelog section.

## Vocabulary

Use the terms in [`GLOSSARY.md`](GLOSSARY.md) in code, flags, documents and messages, and none of the words it lists under _Avoid_. A new concept gets a glossary entry before it gets a flag. Documentation follows [`docs/DOCUMENTATION_STANDARDS.md`](docs/DOCUMENTATION_STANDARDS.md), and every durable page is routed from [`docs/README.md`](docs/README.md).

## The AGPL boundary

`design-book`, which theme-book uses to build themes, is licensed AGPL-3.0-only, and it stays behind this local CLI. Never add it as a runtime dependency of a project that is not AGPL-compatible. Commit only the generated static CSS or JSON tokens to a target repository. The licensing section of [`skills/theme-book/SKILL.md`](skills/theme-book/SKILL.md) gives the full note.

## Never do these

- Do not weaken, skip or delete a test to go green.
- Do not claim a check passed that you did not run, and report a failure with its output.
- Do not fabricate example output in documentation.
- Do not move a published tag. Cut another patch release instead.
- Do not bypass a commit hook or force-push shared history.

Each rule protects evidence: a test, a command's output or a tag is only worth citing if nobody has quietly changed it.
