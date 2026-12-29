# Testing strategy

Write a failing behaviour test first for a new feature or a fix, see it fail for the expected reason, then implement.

These seams are agreed; ask the owner only about a new kind of seam:

- **The command**, run as a process in a made-up world: `world()` and `team()` of `tests/world.mjs`, `tests/<subject>.test.mjs`. Repositories are folders by `file://`, `fakeGithub()` stands for GitHub and `gh`. Most behaviour is tested here, by what lies in the folders afterwards.
- **An action of the panel** through its real server: `tests/panel.test.mjs`.
- **The answers for the tab in Herdr**: `src/herdr/ask.mjs` in `tests/herdr.test.mjs`, the logic of the tab, `shelf.js`, in `tests/shelf.test.mjs`.
- **The program as people get it**, on three systems: `tests/package.mjs`.
- **What is drawn**, in the panel and in the tab, has no tests: it is looked at by [verify.md](verify.md), the state before the change included. The scheme of a pack is a file of the command, `skl pack flow <pack> --svg`, so its geometry is tested there, by the numbers in it.

One test covers one risk; which ones are worth keeping: `tests.md` of the `pipeline` skill. While building run the file you touch, one test of it with `node --test --test-name-pattern '<words>' tests/<file>`; when everything runs: “Checks” of [the settings](project-settings.md).

Tests use invented names, `hub`, `shop`, `site`, `ann`, and no network.
