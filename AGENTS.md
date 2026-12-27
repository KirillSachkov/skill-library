# Skill Library

The `skl` command and its local panel. The command has no runtime dependencies: plain ES modules for Node 20+, on macOS, Linux and Windows.

- `src/commands/` parses arguments and prints. `src/actions.mjs` changes `skills.json` and the lock. `src/plan.mjs` with `src/inspect.mjs` compares folders with them. `src/store.mjs` holds the skills themselves: folders `skills/<key>`, earlier texts, merges. Skills are placed only by `src/apply.mjs` with `src/folders.mjs`; `src/marks.mjs` writes down in a project which version was put there. `src/search.mjs` reads the disk and changes nothing. `src/census.mjs` joins all of it in one list for `skl scan`: copies, texts, loads and the question about each skill.
- The library changes first in memory (`stage` in the store), so a plan shows exactly what will be written. Work in other folders is returned as a function and runs after the decision is written.
- An edit in a project is somebody's work: it is taken once it is committed on the main branch, and a text that the library never had is never replaced without a question. Cases live in `tests/versions.test.mjs`.
- Every change of the library goes through `decide()` in `src/journal.mjs`: it is written whole or not at all and can be undone.
- Every command that writes shows a plan without `--apply`. A copy that the program did not install is never replaced without a decision of the person.
- `src/commands/program.mjs` with `src/program.mjs` holds the life of the program: `doctor`, `upgrade`, `uninstall`. `install.sh` and `install.ps1` put it on a computer. `tests/package.mjs` walks the whole way: install, use, upgrade, uninstall, come back.
- A new format of the library raises `VERSION` in `src/config.mjs` and is converted in `src/migrate.mjs`; agents must see their skills at every moment of it.
- `src/session-logs.mjs` reads the session logs of Claude Code and Codex, `src/usage.mjs` matches the loads with the skills that stand. The logs are private conversations: they are opened for reading only, the cache takes no text from them, only folders, times and who called, and tests use invented ones. Raise `VERSION` there when the parsing changes.
- `src/panel/server.mjs` accepts named actions with a key and runs each in a process of its own, `worker.mjs`. The panel sends no commands, and a folder path only where the person names or picks the folder.
- `herdr/skill-library/` is the Skills tab in Herdr, a mod in the window's own JavaScript, not in Node. It asks `src/herdr/ask.mjs`, one process a question; `src/herdr/place.mjs` puts the tab in and takes it out. The contract with the window is “Tabs of other mods” in the `docs/architecture.md` of [herdr-kit](https://github.com/KirillSachkov/herdr-kit). `panel.js` draws the tab, `windows.js` the windows it opens, `parts.js` what both are made of. `store.js` is one copy for all of them and runs every change as a job of the tab, because the tasks of a window end with it. Logic goes to `shelf.js`, which `tests/shelf.test.mjs` runs. Herdr runs this code without a compiler, so what a list needs is worked out once for each answer (`once`). A switch that reaches several projects shows its consequences first (`foresee`). After a change in what is drawn, run `herdr-app check herdr/skill-library` and look at it on the bench of herdr-kit. A field and a method of one name break the view, and the check does not see it.
- `panel/` is React; `npm run build` writes `web/`, which is committed so that the package installs from Git. Commit it together with the source.
- Tasks and ideas are Issues, their labels and rules: [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md).
- All texts exist in English and Russian side by side: `L('…', '…')`. Keep both.
- Agent folders live in `src/agents.json`. `also` names a folder the agent reads besides the common one. The library puts nothing there, and `asideSkills` in `src/folders.mjs` finds what others did.

Check with `npm test`. Tests run the real command in temporary folders with `SKL_HOME`, `SKL_CONFIG_DIR` and `SKL_CACHE_DIR`; use the same variables to try something by hand. After a change in `panel/`, look at the page at 390, 820 and 1280 pixels in both themes.

This repository is public. Examples, tests and pictures use neutral names only.

Release: raise `version` in `package.json`, push a tag `v<version>`; the workflow tests it and attaches `skill-library.tgz`. The macOS checks do not hold the release, so run `npm test` and `node tests/package.mjs` on a Mac before the tag, also with `npx -y node@20`.
