# Verify here

Facts for `verify-app`. The installed `skl`, the owner's library and the Herdr on this Mac stay untouched: everything runs from the checkout over an invented library.

## Start

From the root of the checkout, at the SHA to verify, with `git status --short` empty:

```sh
node tests/stand.mjs            # .evidence/stand: a library with the packs dev and team, the projects hub and shop, the author ann/skills
. .evidence/stand/env.sh        # in every new shell, but not in the one that runs the tests: skl is this checkout, gh and github.com are folders of the stand
skl status                      # “Everything matches the library.”
```

The stand answers in English; `export SKL_LANG=ru` for the other half of the walk. `skl version` names only the number of the release: the revision is `git rev-parse HEAD`. Without `env.sh` `skl` is the installed program with the owner's library behind it. It refuses to work anywhere in a checkout that has a stand, and the program from the sources (`bin/skl.mjs`, the panel, the tab) refuses everywhere, but elsewhere nothing stops it. So keep a script of your own in `.evidence/` and begin it with `cd "$(dirname "$0")" && . ./stand/env.sh && [ -n "$SKL_CONFIG_DIR" ] || exit 1`. `.evidence/` is yours alone, one for each worktree; once more from nothing: `node tests/stand.mjs`. Another stand beside it, a second computer or the base: `node tests/stand.mjs <empty folder>`. A second computer that connects to the library of the first needs `SKL_HOME`, `SKL_CONFIG_DIR` and `SKL_CACHE_DIR` of its own and a `GIT_CONFIG_GLOBAL` without the `insteadOf` lines, or `connect` does not recognize its projects by their addresses.

Stop: end the panel, `rm -rf .evidence/stand`.

## Drive

**The command.** `skl help` lists it. What a command has done is read in the folders: the library is `.evidence/stand/work/library`, a project `.evidence/stand/work/shop`, what was published `git -C .evidence/stand/github/me/team.git show HEAD:README.md`.

**The panel**, in a browser session of your own:

```sh
SKL_PANEL_KEY=look nohup skl ui --port 0 --no-open > .evidence/panel.log 2>&1 &
sleep 2; cat .evidence/panel.log      # the address; open <address>/packs/team to begin at a page
```

The theme: `localStorage.setItem("skl-theme", "dark")` or `"light"`, then reload. For a picture of the whole page make the window as tall as the page: `--full` takes only what is on screen. Stop: `kill` the process that listens on that port.

| The item needs | How to get it |
| --- | --- |
| A published pack | `skl pack publish team --to me/team`, the same with `--apply` |
| One that is behind | after that edit `skills/wiki/SKILL.md` of the library |
| A pack stopped by a finding | write `/Users/ann/notes` into that file |
| Somebody's pack | a second stand: `node tests/stand.mjs .evidence/two`, `cp -R .evidence/stand/github .evidence/two/`, and in a shell with `.evidence/two/env.sh` `skl drop shop pack:dev --apply`, `skl add shop me/team --as theirs --apply` |
| A skill of an author with news | commit a change of `skills/dev/build/SKILL.md` in `.evidence/stand/author`, `skl update` |
| An edit made in a project | change `.agents/skills/build/SKILL.md` in `work/shop` and commit it there |
| A library of an older format | `w.third()` of `tests/world.mjs`, or a library made by the program of that release: `git worktree add <folder> v4.3.0` |

## The tab in Herdr

On the bench of [herdr-kit](https://github.com/KirillSachkov/herdr-kit), a Linux with Herdr in Docker; its `docs/testing.md` explains the steps with the mouse. The first `up` takes about five minutes: run it in the background, its last line is “Ready”.

```sh
export BENCH=skl-<task>
(cd <herdr-kit> && bench/bench up)
tests/bench.sh                                # this commit, Node.js and a stand of its own, where nothing is published yet; again after each commit
(cd <herdr-kit> && bench/bench do) <<'S'
key ctrl+shift+s
look skl-tab 3
S
(cd <herdr-kit> && bench/bench log)           # “a reload stranded script tasks” is normal here
```

Pictures are in `bench/shots/` of herdr-kit: move yours to `.evidence/`. `theme dark` in a step changes the theme, `"lang": "ru"` in `~/.config/skill-library/device.json` of the bench and the reload button of the tab change the language, `bench/bench sh 'skl …'` runs the command inside. Stop: `(cd <herdr-kit> && bench/bench down)`, then `docker volume rm $BENCH-cargo $BENCH-target; docker image rm $BENCH`.

## Look also at

- The panel at 390, 820 and 1280 px, both themes, the browser's console.
- Both languages of every changed text, and `--json` of a changed command.
- A path with a space, an empty library, a pack without skills.

## Cannot be shown here

- Windows: the `test` jobs of GitHub stand for it.
- The real GitHub: `gh` and github.com are folders of the stand. What a README looks like there is seen after the release, in a published pack.
- What a real agent does with a skill: start a fresh one with the text of the skill and the stand.
