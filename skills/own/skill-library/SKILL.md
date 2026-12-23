---
name: skill-library
description: Add, remove, update, move, pack or check agent skills in any project or globally through the user's skill library, and show the map of what is installed where. Use for «добавь скилл», «поставь пак», «убери скилл», «обнови скиллы», «верни как было», «проверь скиллы», «покажи скиллы», «подключи скиллы».
---

# Skill library

The library decides which skill stands where; its program places the copies. This skill is linked from the library, so find it by the real path of this folder:

1. Resolve the real path of this skill's folder. It ends with `<library>/own/skill-library`. When it does not, this is a stray copy: ask the user where the library is.
2. Read `<library>/README.md` (`README.ru.md` is the same text in Russian, one is enough) and follow the row of its table that matches the request. Read `<library>/HOME.md` too when it exists: it holds the rules of this home project.
3. Run the program as `node <library>/skills.mjs …` from any folder. Name a project by the path in `<library>/skills.json`; name a new one by the path to its repository.

Every change goes in two steps: show the plan the program printed, then repeat the command with `--apply` after the user agrees. Read a third-party skill whole, scripts included, before its plan.

Done when `status` reports no differences for the changed target, and both the library's project and the changed project are saved by their own Git rules. Tell the user the new set appears in a new chat.
