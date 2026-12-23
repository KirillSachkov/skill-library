---
name: skill-library
description: Manage agent skills in any project or globally with the skl command, in place of npx skills or copying folders by hand. Use to add, remove, update, move, pack, create or check skills and to see what is installed where, including «добавь скилл», «поставь пак», «убери скилл», «обнови скиллы», «верни как было», «проверь скиллы», «покажи скиллы».
---

# Skill library

One library decides which skill stands where, and `skl` places the copies. It works from any folder. When the command is missing, ask the user to install it: https://github.com/KirillSachkov/skill-library.

1. **Look.** `skl status --json` shows the library folder, targets, skills and differences; `skl status <project>` is shorter. Read `RULES.md` in the library folder when it exists: it holds this user's own rules.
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
| Take a project's skill into the library, to use it elsewhere | `skl adopt <project> <skill>` |
| Rename, delete | `skl rename`, `skl remove`, back with `skl restore` |
| Sets of skills | `skl pack new, add, drop, edit, rename, delete` |
| New versions | `skl update`, `skl update --apply`, then `skl sync` |
| Call by name only | `skl mode <skill> name`, back with `auto` |
| Two versions compete | `skl settle <target> <skill>` |
| Undo | `skl undo`, then `skl sync` |
| Show everything to the user | `skl ui` |

A target is `global`, a project name or the path to a project folder. `skl help` lists the rest.

- Read someone's skill whole, scripts included, in the folder that `skl get` prints before you install it. The built-in check knows only common tricks. Pass `--accept` only after the user has seen the finding.
- Edit your user's own skill in `own/<name>` of the library, then run `skl sync`. A copy in a project is replaced by the next sync. A skill that `status` calls the project's own is edited in the project.
