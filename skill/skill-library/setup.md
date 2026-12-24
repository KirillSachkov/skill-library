# Setting the library up

From an empty library to a working one, together with the user. The steps go in this order, because each one uses the one before. A step is: look, propose with a recommendation, agree, apply, tell the result in a sentence. The user may stop after any step; the library already works.

Start with `skl doctor` and `skl status --json`, and skip what is already done.

1. **Agents.** `skl agents --all` lists the connected ones and the others found on this computer. A found one may be a leftover, so ask which of them the user works with: `skl agents add <agent>`, `skl agents drop <agent>`. Done when the user has confirmed the list.
2. **The rule.** Offer to add this to the instructions their agents read everywhere, such as `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`. Done when it stands in the file of every connected agent that reads such a file, or the user has declined.

   ```markdown
   Add, edit, update or remove skills in any project with the `skill-library` skill (the `skl` command). Every skill has its original in the library; the folder in a project is a copy.
   ```

3. **Projects.** Ask where the user keeps projects, then `skl scan <folder>`; the whole home folder, `skl scan --all`, only when they agree. Name the projects with skills and those they work in now, and connect **one** first: `skl add <project folder>`. Go through step 4 with it, let the user see the result, then connect the others. The files stay in the project: in `.agents/skills`, which most agents read, and the other agents' folders get links to them. The library takes a copy of each skill once it is committed on `main`. A project whose skills must stay out of the library: `skl set <project> store no`. Done when `skl status` lists every chosen project.
4. **Skills they already have.** Save what Git does not hold before anything moves: copy the agents' global skill folders to `~/skills-before-library` with links resolved (`cp -RL`), and have the project's skill folders committed. Then show one table, a row for each skill that `skl status` and the scan found: skill, where it stands now, where it will stand. Move nothing until the user has agreed to the table. The places:
   - a skill of a project → `skl sync <project> --apply` brings it to the library by itself;
   - the same skill in several projects → the same text needs nothing; for a different one ask whether it should be one skill or a version of that project: `skl settle <project> <skill> --keep all` or `here`;
   - a global one → `skl adopt global <skill>`, or `skl keep <skill>` when another program brought it;
   - someone's, and `adopt` names the source → `skl get <owner/repo@name>` and follow the author;
   - no longer needed → `skl remove`, and it waits in the trash.

   Done when `skl status` names no skill that waits for a decision.
5. **Global or in projects.** Global skills take every agent's attention in every folder. Propose to keep there the ones needed everywhere and to give the others to their projects: `skl drop global <skill> --to <project>,<project>`. When `skl status` says that descriptions do not fit, name the heaviest ones and offer `skl mode <skill> name`.
6. **Packs.** When two projects need the same set of two or more skills, propose a pack with a clear “when”: `skl pack new <pack> --when "…" <skill>…`, then `skl add <project> <pack>`.
7. **A copy outside this computer.** Offer a private repository for the library folder, for a backup and for other computers. After the user agrees, create it with their Git service, add it as `origin`, then `skl save --apply`. Without a repository the same command keeps the history on this computer.
8. **Finish.** `skl sync --apply`, then `skl doctor` ends without `✗` and `skl agents` shows that every agent sees its skills; name whatever is left. Running chats keep their old list of skills, so ask the user to open a new one and say “show which skills are installed here”. When that is right, offer to delete `~/skills-before-library`. Write the user's own rules that `skills.json` cannot hold to `RULES.md` in the library folder. Commit the changed projects by their own rules; where there are none, ask the user.

Close with a short summary: the library folder, the projects, what stands everywhere, and how to go on: open a new chat and ask in plain words, or look at it all with `skl ui`.
