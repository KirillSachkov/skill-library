# Setting the library up

From an empty library to a working one, together with the user. The steps go in this order, because each one uses the one before. A step is: look, propose with a recommendation, agree, apply, tell the result in a sentence. The user may stop after any step; the library already works.

Start with `skl status --json` and skip what is already done.

1. **Agents.** `skl agents --all` lists the connected ones and the others found on this computer. A found one may be a leftover, so ask which of them the user works with: `skl agents add <agent>`, `skl agents drop <agent>`. Done when the user has confirmed the list.
2. **The rule.** Offer to add this to the instructions their agents read everywhere, such as `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`. Done when it stands in the file of every connected agent that reads such a file, or the user has declined.

   ```markdown
   Add, move, update or remove skills in any project with the `skill-library` skill (the `skl` command). A skill folder in a project may be the library's copy, which its next sync restores.
   ```

3. **Projects.** Ask where the user keeps projects, then `skl scan <folder>`; the whole home folder, `skl scan --all`, only when they agree. Name the projects with skills and those they work in now, and connect the chosen ones: `skl add <project folder>`. A project's own skills stay in its Git; their files move to `.agents/skills`, which most agents read, and the other agents' folders get links to them. Done when `skl status` lists every chosen project.
4. **Skills they already have.** List what `skl status` and the scan found and propose a place for each, in groups:
   - used in several projects or everywhere → one original in the library: `skl adopt <project> <skill>`, which keeps it in that project too, then `skl add <project> own/<skill>` for the others; a project's differing copy is decided with `skl settle`;
   - someone's, and `adopt` names the source → `skl get <owner/repo@name>` and follow the author;
   - needed by one project → stays there, `skl keep <project>`;
   - no longer needed → `skl remove`, and it waits in the trash.

   Done when `skl status` finds nothing past the library.
5. **Global or in projects.** Global skills take every agent's attention in every folder. Propose to keep there the ones needed everywhere and to give the others to their projects: `skl drop global <skill> --to <project>,<project>`. When `skl status` says that descriptions do not fit, name the heaviest ones and offer `skl mode <skill> name`.
6. **Packs.** When two projects need the same set of two or more skills, propose a pack with a clear “when”: `skl pack new <pack> --when "…" <skill>…`, then `skl add <project> <pack>`.
7. **A copy outside this computer.** Offer a private repository for the library folder, for a backup and for other computers. After the user agrees, create it with their Git service, add it as `origin`, then `skl save --apply`. Without a repository the same command keeps the history on this computer.
8. **Finish.** `skl sync --apply`, then `skl status --check` ends with code 0 and `skl agents` shows that every agent sees its skills; name whatever is left. Write the user's own rules that `skills.json` cannot hold to `RULES.md` in the library folder. Commit the changed projects by their own rules; where there are none, ask the user.

Close with a short summary: the library folder, the projects, what stands everywhere, and how to go on: open a new chat and ask in plain words, or look at it all with `skl ui`.
