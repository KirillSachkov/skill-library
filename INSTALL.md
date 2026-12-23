# Installing the library with an agent

English · [Русский](INSTALL.ru.md)

For the agent that installs it. Commands that write show a plan; `--apply` carries it out.

## 1. Look

Run `node --version` (20 or newer) and `git --version`. Run `skl status`: if it answers, the library is already here, go to “Update”. If the user has a library in a repository, go to “Another computer”.

## 2. Install the command

```sh
npm install -g https://github.com/KirillSachkov/skill-library/releases/latest/download/skill-library.tgz
skl help
```

When `skl` is not found after that, `npm prefix -g` shows the folder that must be in `PATH`.

## 3. Create the library

The library goes to `~/skill-library`. Name another folder only when the user asks for one: `skl init <folder>`. Show the plan:

```sh
skl init
```

It names the agents it found and the skills that already stand globally; it leaves those alone. `--agents claude-code,codex` chooses agents, `skl agents --all` lists the names. After the user agrees, repeat with `--apply`.

## 4. Make every agent use it

The skill `skill-library` now stands globally, so agents find it when skills come up. Offer the user to add this rule to the instructions their agents read everywhere, such as `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`:

```markdown
Add, move, update or remove skills in any project with the `skill-library` skill (the `skl` command). A skill folder in a project may be the library's copy, which its next sync restores.
```

## 5. Check

`skl status --check` ends with code 0, and `skl agents global` shows `skill-library` for each agent. Name the agents that were skipped. Tell the user to open a new chat and ask “show my skill library”, or to run `skl ui`.

## Take existing skills

`skl adopt global <skill>` or `skl adopt <project folder> <skill>` moves a skill into the library and leaves a working copy in place. Do it for the skills the user names.

`skl add <project folder>` connects a project: its own skills are recorded and stay in the project. `skl scan --all` finds projects and skills all over the home folder; run it when the user asks.

## Another computer

Install the command, then connect the user's repository:

```sh
skl connect <owner/repository> --projects ~/work
```

It is cloned into `~/skill-library`; `--to <folder>` chooses another place. Projects are found by their Git addresses. `skl locate <project> <folder>` names one by hand, `skl locate <project> --skip` says it is not needed here. Then `skl status`, and after the user agrees `skl sync --apply`.

## Update

Repeat the installation command of step 2, then `skl sync`. An untouched copy of the managing skill is refreshed by itself.

**From version 1** (a `skills` folder with `skills.mjs`): `skl use <that folder>` converts `skills.json`, and files in projects stay the same. Afterwards `skl status --check` must pass. Then `skills.mjs`, `src/`, `icons/`, `map.html` and `INSTALL*.md` in the library are no longer needed; remove them after the user agrees.
