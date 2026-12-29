---
name: skill-library
description: Manage agent skills in any project or globally with the skl command, in place of npx skills or copying folders by hand. Use to set the library up, turn it off or uninstall it, add, edit, remove, update, pack, create or check skills, to give a project its own version of a skill, to make a pack public, draw its scheme or install one from a link, and to see what is installed where and which skills are used, including «настрой библиотеку скиллов», «удали библиотеку скиллов», «добавь скилл», «улучши скилл», «в этом проекте пусть скилл делает иначе», «поставь пак по ссылке», «сделай пак публичным», «нарисуй схему пака», «убери скилл», «обнови скиллы», «верни как было», «проверь скиллы», «покажи скиллы», «какими скиллами я не пользуюсь».
---

# Skill library

One folder in Git holds every skill, whoever wrote it and wherever it is used: `skills/<name>`. `skl` puts them where agents look and brings edits back. It works from any folder. When the command is missing, follow https://github.com/KirillSachkov/skill-library/blob/main/INSTALL.md.

- `skills.json` says what stands where: globally, in each project, in packs.
- Globally a skill is a link to the library. In a project it is a copy, saved in the project's Git; `.agents/skills.lock.json` there names the version of each copy.
- One skill may have versions: `tdd` for everybody and `tdd@shop` for one project. In the project's folder both are called `tdd`.

Setting the library up for the first time, or no project is connected yet and the user asks what to do next: follow [setup.md](setup.md). For everything else:

1. **Look.** `skl status --json` shows the library folder, places, skills and differences; `skl status <project>` is shorter. Read `RULES.md` in the library folder when it exists: it holds this user's own rules.
2. **Place.** The user chooses where a skill goes: this project, several projects, everywhere, or a pack. The place is named only when the user's own words name it (“here”, “everywhere”, a project, a pack). Otherwise ask that one question first, with your recommendation, and end your turn there: write no files until the answer comes. A skill that plainly fits one project is still a question, because the user may want it elsewhere too.
3. **Plan.** Run the command without `--apply`. It prints the plan and writes nothing.
4. **Agree.** Show the plan. A request that already names the skill and the place is the agreement, unless the plan touches more than was asked.
5. **Apply.** Repeat the command with `--apply`.

Done when `skl status --check` passes for the changed places, or every remaining difference is named to the user. Tell the user where the skill now stands. Save the library and the changed projects by their own Git rules, the lock file of the project included: `skl save` serves only a library with its own repository, and it also sends the public packs that have changed. Files that may hold keys, `.env` for one, wait there: ask the user whether they go to the library's repository or stay on this computer, the plan names the command and the line for each answer. New skills appear in a new chat.

## Edit a skill

1. Find who else has it: `skl status --json`, `targets[].skills`.
2. The user's words decide whose text changes:
   - “improve tdd” → for everybody;
   - “in this project tdd should…” → a version of this project;
   - unclear, and several places have the skill → ask one question: “For everybody or only for this project?”
3. For everybody: edit `skills/<name>` in the library, then `skl sync --apply`.
   For one project: `skl variant <skill> <project> --apply`, edit `skills/<skill>@<project>`, then `skl sync <project> --apply`. When the project already has its version, edit that one.

An edit made right in a project's folder is fine too. Once it is committed on `main`, `skl sync` takes it: at once when only this project has the skill, after the same question when others have it. Answer with `skl settle <project> <skill> --keep all`, `here` or `library` (the edit goes to the trash). Branches of a project meet in its own Git, the library takes what reached `main`.

When the same lines were changed on both sides, `skl` names a folder with both texts. Write the right text there, show it to the user, then `skl resolve <skill> --apply`.

Agents take a global skill over a project's one with the same name. For a version of a project the common skill must stand in projects, not globally: `skl drop global <skill> --to <projects>`.

## Requests

| Request | Command |
| --- | --- |
| A new skill | `skl new <name> --when "…"`, with `--in <project>` it is listed there at once; then write `skills/<name>/SKILL.md` and sync |
| Put a skill in a project, everywhere, into a pack | `skl add <project> <skill>`, `skl add global <skill>`, `skl pack add <pack> <skill>` |
| Take away, move to projects | `skl drop <place> <skill>`, `skl drop global <skill> --to a,b`; the library keeps the skill |
| Add a project | `skl add <folder>`, or at once with packs and skills. The library takes the skills it has |
| Someone's skill | `skl find <words>`, `skl get <owner/repo@name>`, then `add` with the same address |
| News from authors, and from a common skill for its versions | `skl update`, `skl update --apply`, then `skl sync`; the user's own lines stay |
| A skill the library does not have, or two agents have different texts of one | `skl adopt <place> <skill>` takes it, with `--from <folder>` when the texts differ; `skl keep <skill>` leaves a global one alone; `skl drop <place> <skill>` takes it or a dead link away |
| A mess: what lies where, what is the same, what is not used | `skl scan`: a table with a question for each skill the library has not settled. The proposals for each `advice` are in step 3 of [setup.md](setup.md) |
| Find skills on the disk, only when the user asks | `skl scan <folder>`, the home folder `skl scan --all`; then `skl add <project folder>` or `skl adopt <skill folder>` |
| Rename, delete | `skl rename`, `skl remove`, back with `skl restore` |
| Sets of skills | `skl pack new, add, drop, edit, rename, delete` |
| Make a pack public, send it again, stop | Follow [publish.md](publish.md) |
| Draw or correct the scheme of a pack: in what order its skills work | Follow [flow.md](flow.md) |
| Someone's pack from a link | `skl get <link>` shows and checks it, then `skl add <place> <link>`; `--as <name>` when the user has a pack with this name. Its news come with `skl update`, new skills of the pack with `--new` |
| Give a skill only to some agents | `skl only <skill> claude-code`, back with `all`; agents that read one folder get it together, and the command names them |
| Only the user starts it, the agent does not take it by itself | `skl mode <skill> name`, back with `auto` |
| How a project lives with the library | `skl set <project> files copies` for colleagues on Windows, `edits take` or `leave` instead of the question, `store no` to keep its own skills out of the library |
| Skills for an agent that lives elsewhere, a server for example | `skl add <folder in the library> <skill>... --flat`: that folder holds the skills themselves, and the agent reads it from a clone of the library |
| Which skills are used, which only take context | `skl usage [place]`: loads in 30 days. Name the `not used` ones and let the user choose for each: `skl mode <skill> name`, `skl drop` or leave it. `no data` says nothing about use: report it as unknown |
| Something does not work, or “what is where” | `skl doctor`: each problem comes with its repair |
| Update the program | `skl upgrade` |
| Turn the library off for a while, and back | `skl leave`, `skl connect`; the agents keep their skills as files |
| Remove the program | `skl uninstall`; then take the rule about the library out of the files it lists. The library folder is the user's: delete it only when they ask for exactly that |
| Undo | `skl undo`, then `skl sync` |
| Show everything to the user | `skl ui`; as a tab in the window of Herdr `skl herdr`, away with `skl herdr off` |

A place is `global`, a project name or the path to a project folder. `skl help` lists the rest.

Read someone's skill whole, scripts included, in the folder that `skl get` prints before you install it. The built-in check knows only common tricks. Pass `--accept` only after the user has seen the finding.
