# Installing the library with an agent

English · [Русский](INSTALL.ru.md)

For the agent that installs, updates or removes it. A command that writes shows its plan first; show the plan to the user and repeat it with `--apply` after they agree.

## Install

1. **Look.** Run `skl doctor`.
   - The command is missing: go on with step 2.
   - There is no command `doctor`: the program is older than version 3, go to “Update”.
   - It says that there is no library yet: go to step 3.
   - It names a library: stop, everything is installed. Tell the user what `doctor` shows and offer to repair what it marks.
   - It says that the library was left or its folder is gone: go to “Another computer, or back again”.
2. **Put the program.** It needs Git and Node.js 20 or newer and says so when they are missing.

   ```sh
   curl -fsSL https://raw.githubusercontent.com/KirillSachkov/skill-library/main/install.sh | sh     # macOS, Linux
   irm https://raw.githubusercontent.com/KirillSachkov/skill-library/main/install.ps1 | iex          # Windows, PowerShell
   ```

   Where a policy forbids scripts from the network: `npm install -g https://github.com/KirillSachkov/skill-library/releases/latest/download/skill-library.tgz`.
3. **Ask whether the user already has a library** in a repository, from another computer. If so, go to “Another computer, or back again”.
4. **Create the library.** `skl init` shows the folder, the agents it found and the skills that already stand globally; it leaves those alone. The folder is `~/skill-library`; name another one only when the user asks: `skl init <folder>`. `--agents claude-code,codex` chooses agents.
5. **Check.** `skl doctor` ends without `✗`.
6. **Offer the tab.** When the user has herdr-kit, `skl herdr` shows a plan: a “Skills” tab in the window of Herdr. Offer it and repeat with `--apply` after a yes.
7. **Set up.** Read `skills/skill-library/setup.md` in the library folder and follow it with the user in this chat. When they want to do it later, give them the phrase for a new chat: “set up my skill library”.

## Another computer, or back again

Install the program, then connect the user's repository or the folder that is still here. After `skl leave` the command knows the place itself: `skl connect`.

```sh
skl connect <owner/repository or folder> --projects ~/work
```

A repository is cloned into `~/skill-library`; `--to <folder>` chooses another place. Projects are found by their Git addresses. `skl locate <project> <folder>` names one by hand, `skl locate <project> --skip` says it is not needed here. Then show `skl sync`, apply it after the user agrees, and finish with `skl doctor`.

## Update

`skl upgrade`, then the same with `--apply`. A library of an earlier format is converted, links included, and an untouched managing skill is refreshed. When it prints a plan for skills, continue with `skl sync`.

Versions before 3 have no `upgrade`: repeat the installation line, then run `skl use --apply`. **From version 1** (a `skills` folder with `skills.mjs`): `skl use <that folder> --apply`; afterwards `skills.mjs`, `src/`, `icons/`, `map.html` and `INSTALL*.md` in the library are no longer needed, remove them after the user agrees.

## Turn off or remove

Ask which one the user means when it is not clear.

- **For a while:** `skl leave`. The agents keep their skills as ordinary files, only the skill `skill-library` goes. `skl connect` brings everything back.
- **For good:** `skl uninstall`. The same, and the program, its settings, journal, trash and cache are deleted.

Then finish by hand what the command names: take the rule about the library out of the listed instruction files. The library folder stays; delete it only when the user asks for exactly that and the command has not warned about unsaved work.
