# Implementation rules

## Library

`src/commands/` parses arguments and prints. `src/actions.mjs` changes `skills.json` and the lock. `src/plan.mjs` with `src/inspect.mjs` compares folders with them. `src/store.mjs` holds the skills themselves: folders `skills/<key>`, earlier texts, merges. Skills are placed only by `src/apply.mjs` with `src/folders.mjs`; `src/marks.mjs` writes down in a project which version was put there. `src/search.mjs` reads the disk and changes nothing. `src/census.mjs` joins all of it in one list for `skl scan`: copies, texts, loads and the question about each skill.

Agent folders live in `src/agents.json`. `also` names a folder the agent reads besides the common one. The library puts nothing there, and `asideSkills` in `src/folders.mjs` finds what others did.

A new format of the library raises `VERSION` in `src/config.mjs` and is converted in `src/migrate.mjs`; agents must see their skills at every moment of it.

## Safe output

Text of others and addresses with passwords are made safe in one place, `src/safe.mjs`: the command line prints through `printable()`, answers for programs go through `json()`, a single value in a line of the program through `visible()`. An address that a person types is read by `readAddress` or `address`, and both refuse a password in it. One that is written down already goes on working, `cures()` of `src/publish.mjs` says how to repair it in `skills.json` and in the lock, `skl doctor --apply` does it, and `isCalled()` finds it by the masked form the windows show and send back.

Records from `skills.json` and the lock have no prototype (`bare()` of `src/files.mjs`), so a skill may be called `constructor`; keep it so when you put a new object in place of one.

## Publication

A published pack is built from the library whole and sent to a repository of its own. `src/publish.mjs` compares, prepares and sends, and `publication()` there is the whole step for the command and the panel; `src/pack-build.mjs` builds it in a temporary folder and collects what stops it; `src/pack-files.mjs` reads and writes `skill-pack.json` and the parts of README between marks; `src/leaks.mjs` looks for personal things and keys, `src/keys.mjs` knows what a key looks like, for a line of a file and for an address alike: a kind it names needs its exact form, any other value has to look random, `src/licenses.mjs` tells licenses by their text, `src/github.mjs` talks to `gh`.

The person's own files of a pack lie in `packs/<pack>/` of the library. `packs.<pack>.publish` is a decision, `published.<address>` in the lock is a fact that undo leaves alone; of the records of two computers the one with the later commit of the repository wins. The commit is written there before the push.

An answer of Git is recognized by its English words, so a call whose answer is read goes through `git()` of `src/sources.mjs`, which asks for English.

Files that Git ignores and `.env` stay on the computer: whatever builds or compares a pack lists its files with `outgoing()` of the store, or two computers disagree about what was sent; what Git hid in the folder a skill came from is written down in `lock.hidden` by `stage()`, because the rule does not travel with the text: make a copy of a skill with `draft()` or `carry()`, or the list is lost.

All versions of a skill share it, undo only adds to it, `!name` is the person's word that the file is for everybody, and a name that begins with such a sign is written with a backslash. `src/git-rules.mjs` tells what is hidden, also where a project ignores all its skills.

A hidden text under the name of a file that the library holds openly is written down as `?name`, and it is a finding, `secluded`, until the same text is public; so is one that a project of this computer hides and an earlier version of the program has taken; a text that is going to leave is copied with `shared()`.

Cases live in `tests/publish.test.mjs`, the hard ones in `tests/safety.test.mjs`. A stop and a finding print the way out as whole commands that lead out when they are run as they stand; `tests/ways.test.mjs` takes them from the text and runs them, so give a new stop a row there.

What a consent to publish covers: one thing in one whole line of one file, for one repository; a private key counts as one line. `--accept` lets out only the findings a plan has shown on this computer, `src/seen.mjs` keeps their keys in `seen.json`, never their text. `opened.<address>@<name>` in the lock, kept by `src/opened.mjs`, says that the skill went out there from `name@public`: once that text is gone, the common one goes only with a consent, also after the skill was away from the pack or got another name by `skl rename`.

The first publication stages new README and license files before `decide()`, so they stay after undo on purpose; a license that replaces another one is a part of the decision and comes back.

Whose a skill is when no origin says it, `src/authors.mjs` tells from records and from the text, and a published pack asks the person before it calls such a skill their own. `lock.authors`: the `skills-lock.json` of the project it was taken from names the author; the projects of this computer are asked again before a publication. `lock.doubts`: its text was much like somebody's skill when it was adopted. Every way of adoption calls `noteAuthor()`.

A folder that no command has put into the library has no `versions` in the lock: `cameByHand()` of the store finds it, the person is asked once, and `lock.byHand` keeps the answer for every address and every later text: it is the one consent that is not about a line. A skill with a `file:` origin goes out as the person's own after their consent, and the folder is named nowhere; tests give their author a public name through `insteadOf` of Git (`w.github` in `tests/world.mjs`), so the check has no exception.

`src/save.mjs` saves the library and then sends every published pack that is behind, each on its own; the command and the panel both go through it. It never creates a repository and takes no consent: both belong to `publication()`. How far a pack is behind is told by `standing()` of `src/publish.mjs` from the library folder alone, without the network; its `text` is the same words in every window, and `held` marks a pack that did not go.

Cases live in `tests/save.test.mjs`.

## Flow

The order of work of a pack: `src/flow.mjs` reads `packs/<pack>/flow.json`, names each mistake with its line and keeps the order in step with renamed, removed and returned skills (`follow()`, `putBack()`); `src/flow-picture.mjs` draws it as one SVG without dependencies, 360 units wide, for the panel, the tab, README and `skl pack flow`. Colours stand in the elements themselves, because GitHub and Herdr take no styles, and no font can be measured, so a line is counted wider than it is. Herdr draws only files from its own folder: `pictures()` of `src/herdr/place.mjs` puts them in its cache.

The words of a description become public through the pictures too, so the search reads them as they are drawn, `plainFlow()`, and a description that Git ignores is not drawn for the public. `--svg <file>` is the one command that writes without `--apply`: the person has named the file, and only an earlier scheme is replaced.

Look at every change of the drawing with the ten steps of `FLOW` from `tests/world.mjs`.

Cases live in `tests/flow.test.mjs`.

## Imports

Someone's pack takes the road of someone's skill: `src/install.mjs` reads the repository, `src/foreign.mjs` chooses the version, says what stops it (`arriving()`, `dangerous()`) and brings one skill or the whole pack and tells what the author has changed in it, `src/updates.mjs` brings the texts. `packs.<pack>.from` names the repository; the skills are ordinary skills with `origins`. The person decides what the pack holds here: an update compares two versions of the author, offers the difference once and removes nothing. The version a plan has shown is the one `--apply` brings: `src/seen.mjs` keeps it on this computer. A skill that has left the pack of the author and still changes in his repository is shown with its text and findings (`left`). `skill-pack.json` comes from the internet, so only `readDescription` reads it.

Cases live in `tests/foreign.test.mjs`.

## Distribution

`src/commands/program.mjs` with `src/program.mjs` holds the life of the program: `doctor`, `upgrade`, `uninstall`. `install.sh` and `install.ps1` put it on a computer. `tests/package.mjs` walks the whole way: install, use, publish a pack that another computer installs by its README and follows, upgrade, uninstall, come back.

`skill/skill-library/` is the skill that agents get with the program: `SKILL.md` for every request, `setup.md` for the first setup, `publish.md` for publishing a pack, `flow.md` for its scheme. The program replaces it in a library only while the person has not touched it, and knows the earlier texts by `skill/shipped.json`. When the text changes for the first time after a release, add the fingerprint of the released one there: `hash()` of `src/files.mjs` over the folder at the tag.

## Usage

`src/session-logs.mjs` reads the session logs of Claude Code and Codex, `src/usage.mjs` matches the loads with the skills that stand. The logs are private conversations: they are opened for reading only, the cache takes no text from them, only folders, times and who called, and tests use invented ones. Raise `VERSION` there when the parsing changes.

## Panel

`src/panel/server.mjs` accepts named actions with a key and runs each in a process of its own, `worker.mjs`. The panel sends no commands, and a folder path only where the person names or picks the folder. A pack becomes public only by the plan the person has seen: `packSend` takes its `print` and the keys of the findings let out, and answers `stale` with a new plan when anything has changed. `skl ui <page>` opens the panel at a page, as `packs/team/publish`.

`panel/` is React; `npm run build` writes `web/`, which is committed so that the package installs from Git. Commit it together with the source. `panel/src/publish.tsx` holds the plan of a pack and the saving; a window covers the toasts, so it asks through `ask` of the store and shows the error itself.

## Herdr

`herdr/skill-library/` is the Skills tab in Herdr, a mod in the window's own JavaScript, not in Node. It asks `src/herdr/ask.mjs`, one process a question; `src/herdr/place.mjs` puts the tab in and takes it out. The contract with the window is “Tabs of other mods” in the `docs/architecture.md` of [herdr-kit](verify.md#the-tab-in-herdr). `panel.js` draws the tab, `windows.js` the windows it opens, `parts.js` what both are made of. `store.js` is one copy for all of them and runs every change as a job of the tab, because the tasks of a window end with it. Logic goes to `shelf.js`, which `tests/shelf.test.mjs` runs. Herdr runs this code without a compiler, so what a list needs is worked out once for each answer (`once`). A switch that reaches several projects shows its consequences first (`foresee`).

After a change in what is drawn, run `herdr-app check herdr/skill-library` and look at it on [the bench](verify.md#the-tab-in-herdr). A pack that is behind is sent from the tab; its first publication and whatever stops it open the panel at the plan. A field and a method of one name break the view, and the check does not see it.
