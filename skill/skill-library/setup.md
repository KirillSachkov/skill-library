# Setting the library up

From an empty library to a working one, together with the user. The steps go in this order, because each one uses the one before. A step is: look, propose with a recommendation, agree, apply, tell the result in a sentence. The user may stop after any step; the library already works.

Start with `skl doctor` and `skl status --json`, and skip what is already done.

1. **Agents.** `skl agents --all` lists the connected ones and the others found on this computer. A found one may be a leftover, so ask which of them the user works with: `skl agents add <agent>`, `skl agents drop <agent>`. Done when the user has confirmed the list.
2. **The rule.** Offer to add this to the instructions their agents read everywhere, such as `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`. Done when it stands in the file of every connected agent that reads such a file, or the user has declined.

   ```markdown
   Add, edit, update or remove skills in any project with the `skill-library` skill (the `skl` command). Every skill has its original in the library; the folder in a project is a copy.
   ```

3. **One table.** Ask where the user keeps projects, then `skl scan <folder> --json`; the whole home folder, `skl scan --all`, only when they agree. `skills` holds every skill that is not settled yet: `copies` say where it lies, and copies with the same `text` number are the same; `usage` counts the loads in 30 days and names the projects they came from; `advice` names the question. Show it as one table with a row for each skill: skill, where it lies now, how often and where it was called, what you propose and why. The proposals:

   | `advice` | Propose |
   | --- | --- |
   | `dead-link` | take the link away: `skl drop <place> <skill>` |
   | `choose` | agents read different texts in one place. Compare them, tell the difference in a sentence, recommend one: `skl adopt <place> <skill> --from <folder>` |
   | `compare` | different texts in different places. One skill for everybody: `skl settle <place> <skill> --keep all`, or a version of the project: `--keep here` |
   | `twin` | keep it global when several projects call it, otherwise only in the projects: `skl drop global <skill>` |
   | `aside` | it lies in the folder of one agent. Move it to the common one, so that every agent sees it: `skl adopt <place> <skill>` |
   | `idle` | nobody called it: `skl drop global <skill>`, it waits in the trash for 30 days. Ask first whether it is for a rare task |
   | `move` | called only in one or two projects: `skl drop global <skill> --to <project>,<project>` |
   | `global` | called in many places: `skl adopt global <skill>` |
   | `ask` | no data about use. Read the description, propose global or projects, and ask |
   | `shared`, `project` | nothing: the library takes the skill from its project with sync |
   | `loose` | lies outside projects: `skl adopt <folder>` when the user needs it |

   A global skill of another program stays with it: `skl keep <skill>`. When `adopt` names the author of a skill, `skl get <owner/repo@name>` follows the author. Global skills take every agent's attention in every folder, so propose to keep there only what is needed everywhere. Done when the user has agreed to every row; nothing has moved yet.
4. **Projects.** First save what Git does not hold: copy the agents' global skill folders to `~/skills-before-library` with links resolved (`cp -RL`, a dead link is left out), and have the projects' skill folders committed. Connect **one** project: `skl add <project folder>`, then `skl sync <project> --apply`. The files stay in the project: in `.agents/skills`, which most agents read, and the other agents' folders get links to them. The library takes a copy of each skill once it is committed on `main`. Let the user see the result, then connect the others from the table and those they work in now. A project whose skills must stay out of the library: `skl set <project> store no`. Done when `skl status` lists every chosen project.
5. **Carry the table out.** Run the agreed commands, plan first, then `--apply`: the projects' rows, then the global ones, because `--to` needs a connected project. Then `skl scan` again: done when it shows no question the user has not answered. When `skl status` says that descriptions do not fit, name the heaviest ones and offer `skl mode <skill> name`.
6. **Packs.** When two projects need the same set of two or more skills, propose a pack with a clear “when”: `skl pack new <pack> --when "…" <skill>…`, then `skl add <project> <pack>`.
7. **A copy outside this computer.** Offer a private repository for the library folder, for a backup and for other computers. After the user agrees, create it with their Git service, add it as `origin`, then `skl save --apply`. Without a repository the same command keeps the history on this computer.
8. **Finish.** `skl sync --apply`, then `skl doctor` ends without `✗` and `skl agents` shows that every agent sees its skills; name whatever is left. Running chats keep their old list of skills, so ask the user to open a new one and say “show which skills are installed here”. When that is right, offer to delete `~/skills-before-library`. Write the user's own rules that `skills.json` cannot hold to `RULES.md` in the library folder. Commit the changed projects by their own rules; where there are none, ask the user.

Close with a short summary: the library folder, the projects, what stands everywhere, and how to go on: open a new chat and ask in plain words, or look at it all with `skl ui`.
