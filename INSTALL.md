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

## 4. Check and go on

`skl agents global` shows `skill-library` for each agent; name the ones that were skipped. That skill teaches the agents to use the library.

Then set the library up with the user: read `own/skill-library/setup.md` in the library folder and follow it in this chat. When the user wants to do it later, tell them the phrase for a new chat: “set up my skill library”.

## Another computer

Install the command, then connect the user's repository:

```sh
skl connect <owner/repository> --projects ~/work
```

It is cloned into `~/skill-library`; `--to <folder>` chooses another place. Projects are found by their Git addresses. `skl locate <project> <folder>` names one by hand, `skl locate <project> --skip` says it is not needed here. Then `skl status`, and after the user agrees `skl sync --apply`.

## Update

Repeat the installation command of step 2, then `skl sync`. An untouched copy of the managing skill is refreshed by itself.

**From version 1** (a `skills` folder with `skills.mjs`): `skl use <that folder>` converts `skills.json`, and files in projects stay the same. Afterwards `skl status --check` must pass. Then `skills.mjs`, `src/`, `icons/`, `map.html` and `INSTALL*.md` in the library are no longer needed; remove them after the user agrees.
