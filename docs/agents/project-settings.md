# Project settings

The `pipeline` skill holds the order of work. Here is what this project decides.

| Question | Here |
| --- | --- |
| Stage | In use: people install the released version |
| Merge | By default show the checked draft PR and evidence, then [wait](issue-tracker.md) before merging. With explicit merge approval in the assignment or later, merge after checks without asking again. |
| After the merge | `main` serves the [installer files](#size) directly. Report this effect before merging them and stop before merge if release is excluded. Project instructions take effect on checkout without a CLI release. A separate [release](#release), installation or deployment requires an explicit request for that action. |
| Delivery | PR into `main`, merged by `land.py` as [pipeline.json](pipeline.json) says |
| Workplace | A worktree: `git fetch && git worktree add -b <task> ~/Worktrees/skill-library/<task> origin/main`. `npm ci` there before `npm run build` |
| Checks | Run affected test files while working. Before the PR run `npm run check` once on the committed change on a Mac. It builds the panel, compares `web/` with Git and runs all tests and the package lifecycle. Repeat on a new head. |
| CI | Require all four `test` jobs and `panel` in `Test` on the PR, `main` and release tag. Follow each revision with `.github/wait.sh <branch-or-tag> <commit>`. Investigate any failure. The separate Mac workflow is manual and optional. For platform-specific changes without a local Mac use `gh workflow run mac.yml --ref <branch>`. |
| Verification | `verify-app` with [verify.md](verify.md) |
| Tests | [testing.md](testing.md) |
| Shared between sessions | The installed `skl`, the owner's library with `~/.config/skill-library` and `~/.cache/skill-library`, and the Herdr on this Mac belong to the owner: a task runs the program of its own checkout over [a stand](verify.md#start). Only the last step of a [release](#release) touches them. A bench of herdr-kit takes a `BENCH` of its own |

## Size

Always full here, besides the common list:

- `src/apply.mjs`, `src/folders.mjs`, `src/journal.mjs`, `src/store.mjs`, `src/trash.mjs`: they write and delete a person's skills, and undo depends on them;
- what decides whether something becomes public: `src/publish.mjs`, `src/save.mjs`, `src/github.mjs`, `src/pack-build.mjs`, `src/leaks.mjs`, `src/keys.mjs`, `src/seen.mjs`, `src/opened.mjs`, `src/authors.mjs`, `src/licenses.mjs`;
- `src/migrate.mjs` and every new field in `skills.json`, the lock or `skill-pack.json`: older versions of the program and other computers read them. A field that an older version may ignore leaves `VERSION` as it is, anything else raises it;
- `install.sh`, `install.ps1`, `INSTALL.md`, `INSTALL.ru.md`: people and their agents read them from `main`, so the merge is their release.

Contracts of other programs are here the commands and options of `skl`, its exit codes, the answers of `--json`, the files of a library and of a published pack. The words of a printed line are not.

## Release

A tag `v<version>` runs `Test` again and then publishes `skill-library.tgz`. The install line and `skl upgrade` take the latest release; an upgrade converts the library, and replaces the managing skill and the Skills tab when the person has not changed them.

1. What will change: `git log --oneline $(gh release view --json tagName -q .tagName)..origin/main`
2. The version, in the PR once both merge and release are authorized: `npm version <X.Y.Z> --no-git-tag-version`. A new ability raises the second number, a fix the third. On this commit, on a Mac, `npm run check` and `npx -y node@20 tests/run.mjs && npx -y node@20 tests/package.mjs`: no job of the release runs on macOS. The tree that is released has passed them already → go on.
3. Release: `git tag v<X.Y.Z> <commit of main> && git push origin v<X.Y.Z>`, then `.github/wait.sh v<X.Y.Z> v<X.Y.Z>`. The run is green and has published the release. It failed → nothing is published: `gh run rerun <id> --failed` when the check was flaky, otherwise fix `main` and release the next number.
4. Check: `gh release view v<X.Y.Z>` lists `skill-library.tgz`, and a clean Linux gets that version:

   ```sh
   docker run --rm node:22-bookworm sh -c 'curl -fsSL https://raw.githubusercontent.com/KirillSachkov/skill-library/main/install.sh | sh && skl version'
   ```

   Check the program on this Mac with `skl upgrade`, the same with `--apply`, then `skl doctor`. Keep this check pending until installation here is explicitly authorized.
5. Previous version back: `gh release edit v<previous> --latest`. Whoever has upgraded keeps the new one until the next release. A library that a new `VERSION` has converted stays converted. A fault in `install.sh` needs a revert on `main` instead.

## Clean up

- The stand and the bench: “Stop” in [verify.md](verify.md#start).
- From the main checkout: `git pull --ff-only`, `git worktree remove ~/Worktrees/skill-library/<task>`, `git branch -D <branch>`. `node_modules/` and `.evidence/` go with the worktree.
