# Skill Library

The `skl` command and its local panel. The command has no runtime dependencies: plain ES modules for Node 20+, on macOS, Linux and Windows.

| Task | Start here |
| --- | --- |
| Build, fix or change anything, merge, release | The `pipeline` skill with [the settings](docs/agents/project-settings.md) |
| Discuss or plan a change | [Documents and decisions](docs/agents/domain.md) |
| Record a task or expand it into a spec | `to-spec` with the [issue tracker](docs/agents/issue-tracker.md) |
| Record an idea or take the next task | [Issue tracker](docs/agents/issue-tracker.md) and [local labels](docs/agents/triage-labels.md) |
| Run a check, write a test, look at the panel or the tab | [Tests](docs/agents/testing.md), [a stand with an invented library](docs/agents/verify.md) |
| Change these instructions or a skill | The `pipeline` skill too, with `writing-for-agents` for the text. The skills in `.agents/skills` are copies from the library: change them with `skill-library`. `skill/skill-library/` is a part of this program and is changed here |

## Rules for every change

This repository is public. Examples, tests, pictures, Issues and commits use neutral names only: names, paths and projects of the owner's computer stay out.

- All texts exist in English and Russian side by side: `L('…', '…')`. Keep both.
- The library changes first in memory (`stage` in the store), so a plan shows exactly what will be written. Work in other folders is returned as a function and runs after the decision is written.
- Every change of the library goes through `decide()` in `src/journal.mjs`: it is written whole or not at all and can be undone.
- An edit in a project is somebody's work: it is taken once it is committed on the main branch, and a text that the library never had is never replaced without a question. Cases live in `tests/versions.test.mjs`.
- Every command that writes shows a plan without `--apply`. A copy that the program did not install is never replaced without a decision of the person.
- Only `--svg <file>` can write without `--apply`. It may replace only a previous diagram.
- Never force a push or print or store a key value.

## Before editing

Read each matching section for implementation rules and required checks.

- Commands, sync, scan, placement, agent folders or migrations → [Library](docs/agents/implementation.md#library)
- External text, addresses, JSON or lock records → [Safe output](docs/agents/implementation.md#safe-output)
- Pack builds, Git, hidden files, keys, licenses, consent, adoption or save → [Publication](docs/agents/implementation.md#publication)
- Pack diagrams, skill renames, removals or restores → [Flow](docs/agents/implementation.md#flow)
- Third-party packs, installation of skills or updates → [Imports](docs/agents/implementation.md#imports)
- Installers, doctor, upgrade, uninstall or the bundled skill → [Distribution](docs/agents/implementation.md#distribution)
- Session logs, usage metrics or their cache → [Usage](docs/agents/implementation.md#usage)
- Panel actions, workers or React views → [Panel](docs/agents/implementation.md#panel)
- Skills tab, windows or placement in Herdr → [Herdr](docs/agents/implementation.md#herdr)
