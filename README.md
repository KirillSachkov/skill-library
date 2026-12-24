# Skill Library

English · [Русский](README.ru.md)

**One folder with skills for all your AI agents, projects and computers.** You keep skills in one place, and the `skl` command puts each of them where Claude Code, Codex, Cursor, OpenCode and 80 more agents look for them.

![Overview: one library, lines to every agent](docs/images/overview.en.png)

## Why

Without a library, skills multiply: a copy in every project, another in every agent, each a little different. Here:

- **One source.** Your own skills live in one folder. Fix a skill there, and every agent gets the new text.
- **The right skills in the right place.** Some stand in all projects, others only where they are needed. A pack installs a set with one switch.
- **Nothing changes behind your back.** Every command shows a plan first. A copy edited by hand is never overwritten silently.
- **Everything in sight.** The library shows skills that live in your projects and the ones that appeared past it. Project files stay ordinary files.
- **Someone's skills under control.** The exact version is recorded, a new one shows its changes before you accept it, and a check looks for common tricks.
- **Works for you or for your agent.** Ask in plain words, use the command, or open the panel.

No account, no server, no telemetry. The library is a plain folder in Git.

## Start

You need Git and Node.js 20 or newer. Choose one way.

**With your agent.** Send it this, it does the rest and asks you where a choice is yours:

```text
Read https://github.com/KirillSachkov/skill-library/blob/main/INSTALL.md and install the skill library for me. Show me the plan first.
```

**By hand.** Two commands:

```sh
curl -fsSL https://raw.githubusercontent.com/KirillSachkov/skill-library/main/install.sh | sh     # macOS, Linux
skl init
```

On Windows the first one is `irm https://raw.githubusercontent.com/KirillSachkov/skill-library/main/install.ps1 | iex`. The script only checks Git and Node.js and runs `npm install -g` with the [latest release](https://github.com/KirillSachkov/skill-library/releases/latest).

### What happens next

| Step | You | What it does |
| --- | --- | --- |
| 1. Install | send the text or run the two commands | `skl init` creates the library folder, finds the agents on this computer and gives each of them one skill, `skill-library`. Skills you already have stay untouched |
| 2. Set up | open a new chat and say “set up my skill library” | the agent takes `skill-library` and goes through its [setup guide](skill/skill-library/setup.md) with you: agents, projects, the skills you have, packs, a private repository. It proposes, you decide |
| 3. Every day | ask in plain words, in any project | the same skill turns the request into a plan of `skl`, asks where to put the skill if you did not say, and carries it out |
| 4. Look | `skl ui` | the panel shows every skill, project and agent, switches skills on and off, and tells what needs a decision |

Skills are created, found and installed by the agent: it reads someone's skill before installing and writes a new one with you. The panel is for looking and switching.

## Use

**Ask your agent, in any project:**

- “Show which skills are installed here.”
- “Find a skill for release notes and add it to this project.”
- “Make my `design-review` skill available everywhere.”
- “Create a skill for our releases, only for this project.”
- “Add this project to the library with the `code` pack.”
- “Collect these three into a pack and connect it to two projects.”
- “Which skills do I not use?”
- “Check my skills for new versions.”

**Or open the panel:** `skl ui`

![Skills with filters by project and source](docs/images/skills.en.png)

**Or use the command:**

```sh
skl get mattpocock/skills@tdd                    # download, check and read
skl add ~/work/shop mattpocock/skills@tdd        # the plan
skl add ~/work/shop mattpocock/skills@tdd --apply
skl new release-notes --when "Writes release notes" --apply              # yours, for any project
skl new deploy --when "Deploys the shop" --in ~/work/shop --apply        # lives in one project
skl add ~/work/site                              # a new project, without skills yet
skl pack new code --when "the project holds code" tdd code-review --apply
skl add shop code --apply
skl status                                       # what stands where, and what appeared past the library
skl scan ~/work                                  # look for skills in a folder; --all looks everywhere
skl usage                                        # how often each skill was loaded, and which were not used
skl update                                       # new versions with their changes
skl undo                                         # take the last decision back
```

`skl help` lists everything. `--json` gives an answer for programs.

## How it works

```text
your library (a folder in Git)
├── skills.json        which skill stands where
├── skills.lock.json   exact versions of someone's skills
└── skills/            your skills
        │
        │  skl sync
        ├── ~/.agents/skills, ~/.claude/skills, …   for all projects: links to your skills
        └── project/.agents/skills, .claude/skills  for one project: copies, so they travel with its Git
```

- **Global or in a project.** Agents see a global skill in every folder. A project skill takes no attention elsewhere.
- **Copies in projects are real files.** A teammate without the library gets them with the repository.
- **Skills that only one project needs** live in that project and travel with its Git. `skl new --in` creates one that every connected agent sees. The library knows them: `skl rename`, `move`, `mode`, `remove` and `restore` work with `project:skill`.
- **You choose the place.** One project, several, everywhere or a pack: when you do not say, the agent asks.
- **For some agents only.** `skl only <skill> claude-code` leaves a skill to the agents you name. Codex, Cursor and many others read one folder, `.agents/skills`, so they get it together.
- **By name only.** `skl mode <skill> name` hides a skill's description from the agent until you call it. The panel shows how much of the limit descriptions take, and `skl status` warns when they do not fit.

### What is where

| Place | What it holds | Who changes it |
| --- | --- | --- |
| `~/skill-library` | your skills in `skills/`, the list of what stands where, versions. Keep it in a private repository | you, your agent and `skl` |
| `~/.agents/skills`, `~/.claude/skills` and the like | skills for all projects | `skl` |
| `<project>/.agents/skills`, `.claude/skills` | skills of one project, saved in its Git | `skl` places library skills, the project's own ones are edited there |
| `~/.config/skill-library` | settings of this computer: agents, project folders; the journal and the trash | `skl` |
| `~/.cache/skill-library` | downloaded skills of others and the counted loads, may be deleted | `skl` |

`skl doctor` shows these places on your computer. `XDG_CONFIG_HOME` and `XDG_CACHE_HOME` are respected; on Windows the settings are in `%APPDATA%`.

### What the library watches

1. **The agents.** `skl agents` asks each one what it really sees, its built-in skills and plugins included.
2. **Connected projects and the agents' own folders.** A skill that appeared there past the library is listed as found in `skl status` and in the panel. You decide: leave it where it is (`skl keep`), take it into the library (`skl adopt`) or delete it (`skl remove`).
3. **The whole disk, when you ask.** `skl scan <folder>`, `skl scan --all` or the button in the panel finds projects and forgotten skills. It reads names only, and skips packages, caches and folders of programs.

The project itself needs none of this. Its skills are files in its own Git, and a colleague without the library sees the same skills. When colleagues use Windows, where Git may not write links, `skl files <project> copies` puts files into every agent's folder.

### Which skills are used

`skl usage` and **Control → Usage** in the panel show how many times each skill was loaded in the last 30 days, globally and in every project, and which ones only take place in the context. They tell apart the loads the agent chose and the ones you called by name.

- **The source is the session logs** that Claude Code (`~/.claude/projects`) and Codex (`~/.codex/sessions`, `archived_sessions`) already keep. The program only reads them: no hooks, nothing is sent. Its cache holds the log's name, size and time, the skill's folder, the time of the load and who called it, no text of a conversation. The next run reads only the changed logs.
- **A load** in Claude Code is a call of the skill. In Codex it is a command that reads the `SKILL.md` of a certain skill, once a session, or a skill you named.
- **“No data” is not “not used”.** It stands where the agents that see the skill left no logs, some logs could not be read, or a skill with this name was loaded from a folder that is gone. Codex packs older logs: reading them needs Node.js 22.15 or the `zstd` command.
- **Other agents** keep no logs the program knows. A skill that only Cursor loads may look unused when Claude Code sees it too, so check the line about the logs.

Nothing is removed by itself: you decide.

### Agents

The program knows the folders of 84 agents. Claude Code, Codex, OpenCode, DeepSeek Harness and Gemini CLI can be asked directly: `skl agents` shows what each of them really sees, without calling a model. For the others the files are checked.

An agent that is not on the list needs one line in `skills.json`:

```json
{ "folders": { "my-agent": { "global": ".my-agent/skills", "project": ".my-agent/skills" } } }
```

An agent that lives elsewhere, on a server for example, gets a folder of its own inside the library: `skl add ~/skill-library/server skills/notes --flat`. The agent reads it from a clone of the library.

### Several computers

The library is `~/skill-library` unless you name another folder. Keep it in a private repository. On another computer:

```sh
skl connect you/skills
```

It finds your projects by their Git addresses. `skl save` sends changes, `skl pull` fetches them.

### Safety

`skl check` looks for hidden characters, links out of the skill's folder, programs disguised as documents, commands that download and run, and reading of keys. It knows only common tricks, so read someone's skill before you install it.

The panel works on `127.0.0.1` only, needs a key from the command, refuses requests from other sites, and stops half an hour after its tab is closed.

## Check, update, leave

| You want | Command |
| --- | --- |
| See what is wrong and what repairs it | `skl doctor` |
| Update the program | `skl upgrade --apply` |
| Turn the library off for a while | `skl leave --apply` |
| Turn it on again | `skl connect --apply` |
| Remove the program | `skl uninstall --apply` |

Without `--apply` each of them only shows what it would do. You can ask your agent for the same in plain words.

**Your skills never leave with the program.** On `leave` and `uninstall` links turn into ordinary copies, so every agent and project keeps its skills. Only the skill `skill-library` goes, because it serves the program itself. `uninstall` also deletes the settings, the journal, the trash and the cache.

**The library folder stays**, it is yours. The commands warn when it holds something its repository does not. Delete it by hand, after `skl leave`: links to your own skills lead into it.

**To come back**, install the program and run `skl init` or `skl connect <folder or repository>`. Skills, packs and projects are as before. After `leave` the computer also remembers its agents and project folders. A skill you edited in the meantime waits for your decision.

## Development

```sh
npm install
npm test           # in temporary folders, your skills are not touched
npm run build      # the panel, into web/
```

The command has no dependencies. React and Vite only build the panel. See [AGENTS.md](AGENTS.md).

MIT. Agent folders and the idea of a board come from [skillshare](https://github.com/runkids/skillshare); see [THIRD_PARTY.md](THIRD_PARTY.md).
