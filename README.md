# Skill Library

English · [Русский](README.ru.md)

**One folder with skills for all your AI agents, projects and computers.** You keep skills in one place, and the `skl` command puts each of them where Claude Code, Codex, Cursor, OpenCode and 80 more agents look for them.

![Overview: one library, lines to every agent](docs/images/overview.en.png)

## Why

Without a library, skills multiply: a copy in every project, another in every agent, each a little different. Here:

- **One source.** All skills live in one folder: yours, someone's, and those of single projects. Fix a skill there, and every agent gets the new text.
- **Edit where you are.** An edit made in a project comes back to the library. It asks one question: for everybody or only for this project?
- **Versions when you want them.** One project may have its own `tdd`. It remembers the common one and can take its news.
- **The right skills in the right place.** Some stand in all projects, others only where they are needed. A pack installs a set with one switch, and a [public pack](#public-packs) gives it to everybody.
- **Nothing changes behind your back.** Every command shows a plan first. A copy edited by hand is never overwritten silently.
- **Nothing is lost.** Delete a project, and its skills stay in the library. Delete the library, and projects keep working: they hold ordinary files.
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
- “Improve `tdd`: write one test at a time.”
- “In this project let `tdd` run the tests in Docker.”
- “Add this project to the library with the `code` pack.”
- “Collect these three into a pack and connect it to two projects.”
- “Make this pack public.”
- “Draw a scheme of this pack.”
- “Install the pack from this link: …”
- “Which skills do I not use?”
- “Check my skills for new versions.”

**Or open the panel:** `skl ui`

![Skills with filters by project and source](docs/images/skills.en.png)

**Or open it in [Herdr](https://github.com/KirillSachkov/herdr-kit):** `skl herdr --apply` puts a “Skills” tab beside Files and Changes, ⌘⇧S (Ctrl+Shift+S on Linux). It needs herdr-kit 0.7 or newer.

![The Skills tab in Herdr: Overview, Library and Projects](docs/images/herdr.en.png)

**Overview** says what needs you, with one Sync button and a line to every project. **Library** holds the skills and packs: all of them, those of the thread's project or the global ones, by author, by pack or as a list. **+** adds a skill to the project, and the one beside the search takes skills from a repository after a check. **Projects** is a card for each project. A skill opens in a window with its text, the places where it stands and, when a project has changed it, the difference; “Use in the chat” writes its command into the message field. A pack, and anything that goes to all projects, first shows what will come and what will go. `skl herdr off --apply` takes the tab away.

**Or use the command:**

```sh
skl get mattpocock/skills@tdd                    # download, check and read
skl add ~/work/shop mattpocock/skills@tdd        # the plan
skl add ~/work/shop mattpocock/skills@tdd --apply
skl new release-notes --when "Writes release notes" --apply              # a new skill in the library
skl new deploy --when "Deploys the shop" --in ~/work/shop --apply        # and listed for a project at once
skl add ~/work/site                              # a new project; the library takes the skills it has
skl variant tdd shop --apply                     # shop gets its own version of tdd
skl sync                                         # take edits from projects, bring the others up to date
skl pack new code --when "the project holds code" tdd code-review --apply
skl add shop code --apply
skl status                                       # what stands where, and what differs
skl scan ~/work                                  # one table: where each skill lies, which copies differ, what is not used
skl usage                                        # how often each skill was loaded, and which were not used
skl update                                       # new versions with their changes
skl undo                                         # take the last decision back
```

`skl help` lists everything. `--json` gives an answer for programs.

## The scheme of a pack

A pack where one skill leads the others can show its order of work: the steps, who does each, which skill it calls, the conditions, the ways back, and the routes for tasks of different size. Say to your agent “draw a scheme of the pack `code`”: it reads the skills and writes the order down in `packs/code/flow.json` of the library, and the program draws it. The same picture stands in the panel, where a press on a skill opens its text, in the tab of Herdr and in the README of a public pack, for light and dark themes; an example is [dev-skills](https://github.com/KirillSachkov/dev-skills).

```sh
skl pack flow code                               # the order in words, or what is wrong in it and in which line
skl pack flow code --svg code.svg                # the picture; --dark, --route <id>
```

A rename or a removal of a skill changes the order with it. Without a description you see which skills call each other, and that this is not an order.

## Public packs

A pack can get a public repository of its own: its skills, a README and the licenses. Others install it with one command, also without `skl`, and receive what you change later.

**Publish.** The plan names every file, who will be able to read it, and the name and address on the commit:

```sh
skl pack publish code --to you/code-pack
skl pack publish code --to you/code-pack --apply
```

The repository is created by [GitHub CLI](https://cli.github.com) when you have it and are logged in; otherwise create an empty one yourself. With `--private` the new one is closed, so that you can look first. A README in two languages and a license, MIT or your `--license <file>`, appear in `packs/code/` of the library: write there what the pack is for. The program keeps the parts between its marks up to date: the scheme, the skills, how to install and update, the authors.

**What is checked** before every sending: keys and passwords, home folders, e-mail addresses, your user name, your projects, the words you list in `skills.json` as `"private": ["…"]`, everything `skl check` looks for, whether a skill may be somebody else's, and whether the licenses of other authors let you pass their skills on. The program does not look inside PDF, Office files, archives and other binary files: the plan names them. `.env` files and what Git ignores stay with you. A finding stops the pack. Correct the text, or read the place and repeat with `--accept`: it lets out what the last plan has shown and nothing newer.

**The pack follows the library.** `skl save --apply` saves the library and then sends the packs that have changed; `skl pack publish code --apply` sends one now. `skl status` names a pack that is behind. A change somebody else made in the repository is shown and never overwritten.

**Another text for everybody.** `skl variant tdd public --apply` makes `tdd@public` in the library. It goes out under the name `tdd`, and your projects keep theirs.

**Install somebody's pack,** by the address or the link to its repository:

```sh
skl add ~/work/shop ann/code-pack                # its skills, and what the check has found
skl add ~/work/shop ann/code-pack --apply
skl update                                       # later: what the author has changed
skl update --apply                               # take it; with --new also the skills the author has added
skl sync --apply                                 # and place it in the projects
```

**Stop.** After `skl pack publish code --off --apply` nothing is sent any more. The repository stays; delete it yourself if you do not need it.

## How it works

```text
your library (a folder in Git)
├── skills.json        what stands where
├── skills.lock.json   where skills came from and which texts they had
└── skills/            all skills: tdd, tdd@shop, release-notes, …
        │  ▲
        │  │  skl sync
        ├──│── ~/.agents/skills, ~/.claude/skills, …   for all projects: links to the library
        └──┴── project/.agents/skills, .claude/skills  for one project: copies, so they travel with its Git
```

- **Global or in a project.** Agents see a global skill in every folder. A project skill takes no attention elsewhere.
- **A link globally, a copy in a project.** A link needs no update. A copy is a real file: a teammate without the library gets it with the repository.
- **Two ways.** `skl sync` takes what a project changed and committed on `main`, then brings the other copies up to date. Only one project has the skill – no question. Several have it – one question: for all, only here, or back to the library's text.
- **Versions.** “Only here” makes `tdd@shop`. In the project the folder is still called `tdd`. A different text alone never makes a version: it may be an old copy, and `.agents/skills.lock.json` in the project tells which one was put there.
- **Someone's skill is yours to edit.** The library remembers the author. A new version is merged with your lines; when both changed the same ones, you finish the text by hand.
- **You choose the place.** One project, several, everywhere or a pack: when you do not say, the agent asks.
- **For some agents only.** `skl only <skill> claude-code` leaves a skill to the agents you name. Codex, Cursor and many others read one folder, `.agents/skills`, so they get it together.
- **Who starts it.** Usually the agent takes a skill when it fits the task, and you can call it by name. After `skl mode <skill> name` only you start it: the agent does not see the description until you call the skill. The panel shows how much of the limit descriptions take, and `skl status` warns when they do not fit.

### What is where

| Place | What it holds | Who changes it |
| --- | --- | --- |
| `~/skill-library` | all skills in `skills/`, schemes and READMEs of packs in `packs/`, the list of what stands where, versions. Keep it in a private repository | you, your agent and `skl` |
| `~/.agents/skills`, `~/.claude/skills` and the like | skills for all projects | `skl` |
| `<project>/.agents/skills`, `.claude/skills` | the copies this project uses, saved in its Git | `skl`, and you or your agent when you edit there |
| `~/.config/skill-library` | settings of this computer: agents, project folders; the journal and the trash | `skl` |
| `~/.cache/skill-library` | downloaded repositories, earlier texts and the counted loads, may be deleted | `skl` |

`skl doctor` shows these places on your computer. `XDG_CONFIG_HOME` and `XDG_CACHE_HOME` are respected; on Windows the settings are in `%APPDATA%`.

### What the library watches

1. **The agents.** `skl agents` asks each one what it really sees, its built-in skills and plugins included.
2. **Connected projects.** A skill that appeared there comes to the library with the next `skl sync`. An edited one too, after the question when others use it.
3. **The agents' own global folders.** A skill that another program put there is named in `skl status`: take it (`skl adopt global`), take it away (`skl drop global`) or leave it alone (`skl keep`). Dead links are named too, and skills that lie apart in a folder of one agent, such as `~/.codex/skills` or `.cursor/skills` of a project. When two agents have different texts of one skill, you choose the right one with `--from <folder>`, the other waits in the trash.
4. **The whole disk, when you ask.** `skl scan <folder>`, `skl scan --all` or the button in the panel finds projects and forgotten skills, and skips packages, caches and folders of programs.

**If your skills are a mess,** start with `skl scan <folder with projects>`. It changes nothing and puts everything into one table, arranged by questions: dead links, different texts of one skill, skills nobody called for 30 days, global ones that only one project needs. Each question comes with its command. During the first setup your agent goes through this table with you.

### Settings

Nothing has to be set. When you want it otherwise:

| `skl set <project> …` | What changes |
| --- | --- |
| `files copies` | every agent's folder holds files, not links: for colleagues on Windows, where Git may not write links. `skl set global files copies` does the same for this computer |
| `edits take`, `edits leave` | an edit of a shared skill is taken for everybody at once, or stays in the project; without it `skl` asks |
| `store no` | the library does not keep the skills this project has of its own |

### Which skills are used

`skl usage` and **Control → Usage** in the panel show how many times each skill was loaded in the last 30 days, globally and in every project, and which ones only take place in the context. They tell apart the loads the agent chose and the ones you called by name.

- **The source is the session logs** that Claude Code (`~/.claude/projects`) and Codex (`~/.codex/sessions`, `archived_sessions`) already keep. The program only reads them: no hooks, nothing is sent. Its cache holds the log's name, size and time, the skill's folder, the time of the load, who called it and in which folder the session worked, no text of a conversation. The next run reads only the changed logs.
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

It finds your projects by their Git addresses. `skl save` sends changes, `skl pull` fetches them and joins what both computers changed. A file that may hold keys, such as `.env`, is not saved until you say so.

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

**The library folder stays**, it is yours. The commands warn when it holds something its repository does not. Delete it by hand, after `skl leave`: the global links lead into it.

**To come back**, install the program and run `skl init` or `skl connect <folder or repository>`. Skills, packs and projects are as before. After `leave` the computer also remembers its agents and project folders. A skill you edited in the meantime waits for your decision.

## Development

```sh
npm install
npm test           # in temporary folders, your skills are not touched
npm run build      # the panel, into web/
```

The command has no dependencies. React and Vite only build the panel. See [AGENTS.md](AGENTS.md).

MIT. Agent folders and the idea of a board come from [skillshare](https://github.com/runkids/skillshare); see [THIRD_PARTY.md](THIRD_PARTY.md).
