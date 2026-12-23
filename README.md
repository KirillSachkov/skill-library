# Skill Library

English · [Русский](README.ru.md)

**One folder with skills for all your AI agents, projects and computers.** You keep skills in one place, and the `skl` command puts each of them where Claude Code, Codex, Cursor, OpenCode and 80 more agents look for them.

![Overview: one library, lines to every agent](docs/images/overview.en.png)

## Why

Without a library, skills multiply: a copy in every project, another in every agent, each a little different. Here:

- **One source.** Your own skills live in one folder. Fix a skill there, and every agent gets the new text.
- **The right skills in the right place.** Some stand in all projects, others only where they are needed. A pack installs a set with one switch.
- **Nothing changes behind your back.** Every command shows a plan first. A copy edited by hand is never overwritten silently.
- **Someone's skills under control.** The exact version is recorded, a new one shows its changes before you accept it, and a check looks for common tricks.
- **Works for you or for your agent.** Ask in plain words, use the command, or open the panel.

No account, no server, no telemetry. The library is a plain folder in Git.

## Install

You need Git and Node.js 20 or newer.

```sh
npm install -g https://github.com/KirillSachkov/skill-library/releases/latest/download/skill-library.tgz
skl init
```

`skl init` asks where to keep the library, finds the agents on this computer and installs one skill, `skill-library`. It teaches your agents to use the command. Skills you already have stay untouched.

Prefer to let an agent do it? Send it this:

```text
Read https://github.com/KirillSachkov/skill-library/blob/main/INSTALL.md and install the skill library for me. Show me the plan first.
```

## Use

**Ask your agent, in any project:**

- “Show which skills are installed here.”
- “Find a skill for release notes and add it to this project.”
- “Make my `design-review` skill available everywhere.”
- “Collect these three into a pack and connect it to two projects.”
- “Check my skills for new versions.”

**Or open the panel:** `skl ui`

![Skills with filters by project and source](docs/images/skills.en.png)

**Or use the command:**

```sh
skl get mattpocock/skills@tdd                    # download, check and read
skl add ~/work/shop mattpocock/skills@tdd        # the plan
skl add ~/work/shop mattpocock/skills@tdd --apply
skl new release-notes --when "Writes release notes" --apply
skl pack new code --title Code --when "the project holds code" tdd code-review --apply
skl add shop code --apply
skl status                                       # what stands where
skl update                                       # new versions with their changes
skl undo                                         # take the last decision back
```

`skl help` lists everything. `--json` gives an answer for programs.

## How it works

```text
your library (a folder in Git)
├── skills.json        which skill stands where
├── skills.lock.json   exact versions of someone's skills
└── own/               your skills
        │
        │  skl sync
        ├── ~/.agents/skills, ~/.claude/skills, …   for all projects: links to your skills
        └── project/.agents/skills, .claude/skills  for one project: copies, so they travel with its Git
```

- **Global or in a project.** Agents see a global skill in every folder. A project skill takes no attention elsewhere.
- **Copies in projects are real files.** A teammate without the library gets them with the repository.
- **Skills that only one project needs** may stay in that project. The library shows them and leaves them alone.
- **By name only.** `skl mode <skill> name` hides a skill's description from the agent until you call it. The panel shows how much of the limit descriptions take, and `skl status` warns when they do not fit.

### Agents

The program knows the folders of 84 agents. Claude Code, Codex, OpenCode, DeepSeek Harness and Gemini CLI can be asked directly: `skl agents` shows what each of them really sees, without calling a model. For the others the files are checked.

An agent that is not on the list needs one line in `skills.json`:

```json
{ "folders": { "my-agent": { "global": ".my-agent/skills", "project": ".my-agent/skills" } } }
```

### Several computers

Keep the library in a private repository. On another computer:

```sh
skl connect you/skills
```

It finds your projects by their Git addresses. `skl save` sends changes, `skl pull` fetches them.

### Safety

`skl check` looks for hidden characters, links out of the skill's folder, programs disguised as documents, commands that download and run, and reading of keys. It knows only common tricks, so read someone's skill before you install it.

The panel works on `127.0.0.1` only, needs a key from the command, refuses requests from other sites, and stops half an hour after its tab is closed.

## Leaving

`skl leave --apply` turns links into ordinary copies. Agents keep every skill, and you can remove the program.

## Development

```sh
npm install
npm test           # in temporary folders, your skills are not touched
npm run build      # the panel, into web/
```

The command has no dependencies. React and Vite only build the panel. See [AGENTS.md](AGENTS.md).

MIT. Agent folders and the idea of a board come from [skillshare](https://github.com/runkids/skillshare); see [THIRD_PARTY.md](THIRD_PARTY.md).
