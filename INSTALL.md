# Installing the library with an agent

English · [Русский](INSTALL.ru.md)

The set holds exactly one managing skill, `skill-library`. The user chooses all other skills, packs and sources. Keep existing installations.

## Show the plan first

1. If you were given a link, clone https://github.com/KirillSachkov/skill-library into a temporary folder. Study `skills/README.md`, `skills/skills.mjs` and `skills/src/`. Do not run the commands that install skills.
2. Find a root for the library: an existing project with shared rules, a repository the user picked, or a separate folder. If the place is ambiguous, suggest one. Read the instructions in force there and check which paths are taken. If a library is already there, go to the section on updating.
3. Check Git and Node.js 20+. Find out which clients are installed. Their identifiers and folders are in `skills/README.md`, section “Making a skill visible to every agent”. Read `skills/own/skill-library/SKILL.md`. Offer a global installation for managing skills from any project, or a local one in the library root, as the user prefers.
4. For a new installation into a folder without `skills/`, prepare a temporary copy of the set. In `skills/skills.json` keep the chosen clients in `agents`, add `folders` for clients that are not listed, and add `lang`, the user's language, `en` or `ru`. From the temporary copy, call `node skills/skills.mjs add global own/skill-library` without applying it. For a local installation, replace `global` with `.` and check the taken paths in the target project separately. Show the plan, the permanent place, the links and any conflicts found. Wait for approval.

## Installation

1. Copy the prepared `skills/` folder to its permanent place. Keep other people's settings. Do not replace an existing library with an empty registry.
2. From the parent folder, repeat the plan for the agreed target. If the result matches, run the same command with `--apply`. If other files or a conflict turn up, stop and agree on the difference. The link must lead to the permanent `skills/own/skill-library` folder.
3. Run `node skills/skills.mjs status --check` and `node skills/skills.mjs agents`. Name the clients that were skipped. Save the changes by the project's rules. In a new chat, ask the agent to show the skills: from another project for a global installation, or from the library root for a local one.
4. If a client cannot discover skills, offer to add a pointer to `skills/README.md` to its rules with the condition “For managing skills and packs”. Keep a personal absolute path only in local settings.

## A second device

Take the user's personal repository with their library. Check the project paths, links, list of clients and local rules on the new device. Show missing projects and paths that belong to the previous device before installing. Compare the targets through `status` and show the plan of `sync`. After approval run `sync --apply`, then `status --check` and `agents`. List the skipped projects.

## Updating the program

Compare the managing skill, `skills.mjs`, the whole `src/` folder, the map, the icons and the guide in both languages with the new set. Show the changes and update these files after approval. `agents.mjs` and `lang.mjs` next to `skills.mjs` are left from the earlier layout, delete them. Keep the personal `skills.json`, `skills.lock.json`, `captions.json`, `HOME.md` and every other folder in `own/`. If the managing skill was edited by hand, agree on how to merge it. If it is not there yet, offer to connect it by the steps of the first installation. Removing earlier skills needs a separate decision. Check the rules and `status --check`.
