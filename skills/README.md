# Skill library

English · [Русский](README.ru.md)

One file, [skills.json](skills.json), says which skill stands where: globally, in a pack, in a project. The program [skills.mjs](skills.mjs) places copies and links accordingly (its parts are in `src/`, listed at the top of the file), and `skills.lock.json` holds the exact versions of third-party skills; it appears after the first `get` or installation. A project's own skills folder stays with the project: the library shows it and leaves it alone.

The library lives in the `skills/` folder of a home project, called `home` below. The specifics of this `home` are in `HOME.md` next to this file, if it exists: read it before making changes.

## First run

A fresh copy holds only the managing skill, `skill-library`. Install it with `add global own/skill-library` for the whole device or `add . own/skill-library` for the folder that holds the library. The registry covers the global level, that folder and the projects in `projects`. If the request came from another project, use the full path to its repository. Show the plan and wait for approval before any change. Before `get`, explain that it downloads files to a temporary folder and records the version in the lock.

For the first shared skill of your own, create `skills/own/<name>/SKILL.md` once it is agreed. Connect it with `add global own/<name>` or `add <project> own/<name>`. For a pack, agree on the name and the list, then add an object to `packs` with `title`, `when` and a `skills` array of full references. Show the plan of `add <project> <pack>` and apply it only after approval.

## Workspaces

For one entry point across several repositories, add a workspace to `skills.json`. Use existing project keys. Each included project needs AGENTS.md and installed skills. Keep workspaces one level deep. Skipped projects stay separate.

```json
{
  "projects": { ".": [], "../suite": [], "../editor": [], "../site": [] },
  "workspaces": {
    "../suite": { "includes": ["../editor", "../site"] }
  }
}
```

Run `node skills/skills.mjs sync ../suite` from the home project. Review the plan before adding `--apply`. The library generates links in SKILL.md that point to the owning checkout. The map shows owners, identical skills share one entry and differing implementations block that name. Edit originals at the source. Keep all checkouts available. After changing names, descriptions, invocation settings or membership, sync again and verify with `status ../suite --check` and `agents ../suite`. To retire the links, set `includes` to an empty list and sync before deleting the workspace row.

## Setting up for a device

- Keep your own clients in `agents`; the identifiers are in [Making a skill visible to every agent](#making-a-skill-visible-to-every-agent).
- `lang` sets the language of messages and of the map: `"en"` or `"ru"`. Without it the program uses the system language. `SKILLS_LANG` changes the language for a single run.
- For projects with the same name, pass the full path. The library stores the path relative to the folder that holds it. On Windows, keep a project on the same drive as the library so that it can be added automatically. Folder links are made as junctions.
- After moving things, compare `status --json` with the real folders before `sync`. If a location changed, agree on replacing the key in `projects` and the matching `placed` key in the lock. Keep the `untouched` exceptions, if there are any. Fix the paths first, then check the plan.
- The `agents` command asks the installed command-line clients. A missing client is skipped. If all of them are skipped, check PATH and the choice of clients. To check files only, use `status --check`.

## Where a skill lives

| Where it is useful | Original | How it reaches the agent |
| --- | --- | --- |
| In any project | `own/` or the author | `global` in `skills.json` |
| In several projects of one kind | `own/` or the author | A pack in `packs`, the pack in the project row |
| In one project | `.agents/skills` of that project | Already there, not written to `skills.json` |

- Your own skills live in `own/`: globally and in `home` there is a link to the original, in projects there is a copy. An edit in `own/` reaches projects after `sync`.
- For a third-party skill, choose the author's repository. Check the source, license and dependencies before installing.
- Third-party skills are not edited: an update would lose the edit. If you need your own version, put it in `own/` under another name.
- When a second project needs a project's skill, move it to `own/` and untie it from the first one.
- When a skill calls another skill, record it in `needs`, and the needed one is installed along with it.
- A pack answers “what work happens here”, not “whose skill is this”. One skill can be in several packs and is installed once.
- One name, one content. A global skill is not copied into a project.
- Plugins and built-in skills are installed by their vendors.

## Commands

Run from the root of `home`; Node.js 20+ and Git are required. The target is `global`, `.` (`home` itself) or the name of a project folder; no target means all of them. A project that is not in the list is named by the path to its repository.

```bash
node skills/skills.mjs status [target]            # what is installed and what differs
node skills/skills.mjs add <target> <pack|skill>... [--apply]   # the plan; --apply writes skills.json and installs
node skills/skills.mjs drop <target> <pack|skill>... [--apply]  # the same for removing a pack, a skill or one skill of a pack
node skills/skills.mjs sync [target] [--apply]    # place what is recorded; without --apply only the plan
node skills/skills.mjs get owner/repo@name   # download a third-party skill to read
node skills/skills.mjs update [--apply]         # what is new from the authors; --apply accepts what was shown
node skills/skills.mjs update <source> --back # show the return to the previous version, then update --apply
node skills/skills.mjs agents [target]            # ask the agents themselves which skills they see
node skills/skills.mjs map                      # a page: global skills, projects, packs and who sees what
```

| Request | What to do |
| --- | --- |
| “Add a skill” with a link | `get`, read the whole skill including its scripts, suggest a place using the table above, show the plan of `add` |
| “Install a pack” | `get` the skills of the pack that are not in `skills.lock.json` yet and read them whole. Say what they change, run and call, then show the plan of `add` |
| “Remove a skill” | Say what calls it, show the plan of `drop` |
| “Move a skill to the library” | Show the edit that unties it from the project. After approval move the folder to `own/`, remove the copy and the link in the project, then `add` it to every project that needs it |
| “The new version is worse”, “put it back” | `update <source> --back`, `update --apply`, the plan of `sync` |
| “Check the skills” | `status` and `agents`, then `update` without `--apply` |
| “Show the skills” | `map`: the page is rebuilt, asks the agents for about 25 seconds and opens in the browser. For skills the command lists as having no caption, add one to `captions.json`: up to eight words on what the skill does |
| “Connect the skills” on a new computer | The plan of `sync`, after approval `sync --apply` |

`--apply` runs after a person approves the plan. `add`, `drop` and `sync` change files in other repositories: read the project's `AGENTS.md` before `--apply`, then check and deliver the change by its rules. The line “Git before installing” means that someone's work is in progress in the project: find out whose it is first.

The work is done when `status` shows no differences, `agents` answers that they see everything, and the changes to `skills.json`, `skills.lock.json` and every project are committed. An agent sees the new set in a new chat.

## When the program stops

The program installs what is unambiguous, stops at a disputed skill and prints a line for `skills.json`. Decide yourself when the choice follows from the project's rules. Otherwise show the person both options and your advice.

| What happened | What to do |
| --- | --- |
| A skill is in two packs | Nothing: it is installed once |
| Two packs bring different skills with one name | Compare them, exclude the extra one with a minus: `add <target> "-someone/repo@review"` |
| The name is taken by a global skill | Exclude the project's variant with a minus. If you need exactly that one, give it another name in `own/` |
| The project has its own skill with this name | To keep it: `add <target> "-name"`. To take the shared one: compare it with what you are installing (`get`), save the old folder outside Git, remove it together with the link in `.claude/skills`, run `sync` again |
| The copy was edited by hand, or a skill with this name is already installed globally | Compare it with the original. Move the edit you need into the original or into `own/` under another name, save the old folder outside Git and remove it, run `sync` again |
| Another skill needs the one you removed | Bring it back or remove the one that calls it |
| “Some agents will skip it” | The name, folder or description breaks the [specification](https://agentskills.io/specification). Fix your own skill in `own/`; for a third-party one keep a corrected copy there under another name |
| Different names, the same work | The program cannot see this. Before installing, compare the new skill's description with those already visible in the project. If they fire on the same occasion, keep one |

## Versions

- A source has one version for all projects, recorded in `skills.lock.json`. Your own skills in `own/` are always the latest; Git keeps their versions.
- Nothing updates by itself. `update` shows which skills changed and where to read the difference. Read it before `--apply`: a skill is an instruction with the agent's permissions.
- After `update --apply` projects keep their old copies until `sync`. Start with one project: `sync <target> --apply`, try it on a real task, then do the rest.
- If the check failed, `update <source> --back`. The return applies to every project of the source. One previous version is remembered; older ones are in the history of `skills.lock.json`.

## Making a skill visible to every agent

A skill is installed once, in the project's `.agents/skills` or in `~/.agents/skills`. Most clients read it from there; for the others the library makes links. The paths were checked against the clients' documentation on 2026-12-23.

| Identifier in `agents` | Where it reads from | How the `agents` command checks it |
| --- | --- | --- |
| `codex`, `opencode`, `dsh` (DeepSeek Harness), `gemini-cli` | `.agents/skills` | Asks the client |
| `claude-code` | `.claude/skills`, links are placed there | Asks the client |
| `cursor`, `github-copilot`, `goose`, `kiro-cli` (from 3.7.1), `pi`, `qwen-code`, `windsurf` | `.agents/skills` | Looks at the folders |
| Any other | Its own folder from `folders`, links are placed there | Looks at the folders |

Describe a client that is not listed in `skills.json`. A string sets one folder for both the project and the home folder; an object with `project` and `global` sets different ones. A missing level means the client reads `.agents/skills` there. The folders of many clients are collected in the [vercel-labs/skills list](https://github.com/vercel-labs/skills/blob/main/docs/agents.md); check them against the client's documentation before writing them down.

```json
{
  "agents": ["codex", "trae", "antigravity"],
  "folders": {
    "trae": ".trae/skills",
    "antigravity": { "global": ".gemini/config/skills" }
  }
}
```

For no client to skip a skill:

- `name` matches the folder: lowercase Latin letters, digits, single hyphens, up to 64 characters. `description` is present and at most 1024 characters long. The program checks this in `get`, `add`, `sync` and `status`.
- The whole skill folder may be a link. Codex skips a skill whose `SKILL.md` itself is a link.

Asking does not call a model: Claude Code, Codex, OpenCode and Gemini CLI list their skills, and for DeepSeek Harness its own scanner is run. Run `agents` after adding, moving or removing any skill, including a project's own one. “By name only” is a skill with manual invocation, which Codex does not show to the model. “By folders” means that the files are in place but the client itself was not asked: check it once in a new chat.

The same set does not promise the same behaviour. Fields that belong to one client, such as `context: fork` in Claude Code, are ignored by the others, and tool names differ between clients.
