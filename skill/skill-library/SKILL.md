---
name: skill-library
description: Manage agent skills in any project or globally with the skl command, in place of npx skills or copying folders by hand. Use to set the library up, turn it off or uninstall it, add, remove, update, move, pack, create or check skills and to see what is installed where and which skills are used, including «настрой библиотеку скиллов», «удали библиотеку скиллов», «добавь скилл», «поставь пак», «убери скилл», «обнови скиллы», «верни как было», «проверь скиллы», «покажи скиллы», «какими скиллами я не пользуюсь».
---

# Skill library

One library knows every skill of the agents and connected projects, and `skl` places, moves and deletes them. It works from any folder. When the command is missing, follow https://github.com/KirillSachkov/skill-library/blob/main/INSTALL.md.

Setting it up for the first time, or no project is connected yet and the user asks what to do next: follow [setup.md](setup.md). For everything else:

1. **Look.** `skl status --json` shows the library folder, targets, skills and differences; `skl status <project>` is shorter. Read `RULES.md` in the library folder when it exists: it holds this user's own rules. Skills listed as found appeared past the library: name them to the user and ask what to do with each (the second table), when the request is about them or about the state of skills.
2. **Place.** The user chooses where a skill goes: this project, several projects, everywhere, or a pack. The place is named only when the user's own words name it (“here”, “everywhere”, a project, a pack). Otherwise ask that one question first, with your recommendation, and end your turn there: write no files until the answer comes. A skill that plainly fits one project is still a question, because the user may want it elsewhere too.
3. **Plan.** Run the command from the table without `--apply`. It prints the plan and writes nothing.
4. **Agree.** Show the plan. A request that already names the skill and the place is the agreement, unless the plan touches more than was asked.
5. **Apply.** Repeat the command with `--apply`.

Done when `skl status --check` passes for the changed targets, or every remaining difference is named to the user. Tell the user where the skill now stands. Save the library and the changed projects by their own Git rules: `skl save` serves only a library with its own repository. New skills appear in a new chat.

| Place | Command |
| --- | --- |
| One project, a skill made for it | `skl new <name> --when "…" --in <project>`; it lives in that project's Git, not in the library |
| One or several projects | `skl add <project> <skill>` for each; a new skill first gets `skl new <name> --when "…"` |
| Everywhere | `skl add global <skill>` |
| A pack, and so every project that uses it | `skl pack add <pack> <skill>` |

| Request | Command |
| --- | --- |
| Add a project to the library | `skl add <folder>`, or at once with packs and skills: `skl add <folder> <pack>` |
| Take away, move to projects | `skl drop <target> <skill>`, `skl drop global <skill> --to a,b` |
| Someone's skill | `skl find <words>`, `skl get <owner/repo@name>`, then `add` |
| A found skill stays in its project, under control | `skl keep <project> [skill]` |
| Take a project's skill into the library, to use it elsewhere | `skl adopt <project> <skill>` |
| A skill of one project moves to another | `skl move <project>:<skill> <other project>`; your own unused elsewhere: `skl move skills/<skill> <project>` |
| Find skills on the disk, only when the user asks | `skl scan <folder>`, the home folder `skl scan --all`; then `skl add <project folder>` or `skl adopt <skill folder>` |
| Agents' folders in a project hold files, for colleagues on Windows | `skl files <project> copies`, back with `links` |
| Rename, delete | `skl rename`, `skl remove`, back with `skl restore` |
| Sets of skills | `skl pack new, add, drop, edit, rename, delete` |
| New versions | `skl update`, `skl update --apply`, then `skl sync` |
| Give a skill only to some agents | `skl only <skill> claude-code`, back with `all`; agents that read one folder get it together, and the command names them |
| Skills for an agent that lives elsewhere, a server for example | `skl add <folder in the library> <skill>... --flat`: that folder holds the skills themselves, and the agent reads it from a clone of the library |
| Call by name only | `skl mode <skill> name`, back with `auto` |
| Which skills are used, which only take context | `skl usage [target]`: loads in 30 days. Name the `not used` ones and let the user choose for each: `skl mode <skill> name`, `skl drop` or leave it. `no data` says nothing about use: report it as unknown |
| Two versions compete | `skl settle <target> <skill>` |
| Something does not work, or “what is where” | `skl doctor`: each problem comes with its repair |
| Update the program | `skl upgrade` |
| Turn the library off for a while, and back | `skl leave`, `skl connect`; the agents keep their skills as files |
| Remove the program | `skl uninstall`; then take the rule about the library out of the files it lists. The library folder is the user's: delete it only when they ask for exactly that |
| Undo | `skl undo`, then `skl sync` |
| Show everything to the user | `skl ui` |

A target is `global`, a project name or the path to a project folder. A skill that lives in a project is `<project>:<skill>`; `rename`, `remove`, `restore`, `mode` and `check` take it too. `skl help` lists the rest.

- Read someone's skill whole, scripts included, in the folder that `skl get` prints before you install it. The built-in check knows only common tricks. Pass `--accept` only after the user has seen the finding.
- Edit your user's own skill in `skills/<name>` of the library, then run `skl sync`. A copy in a project is replaced by the next sync. A skill that `status` calls the project's own is edited right in the project and committed there; it is created, renamed, moved and deleted with `skl`.
