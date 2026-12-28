# Drawing the scheme of a pack

A scheme tells a person what happens after they give a task to a pack: which steps go in what order, who does each, which skill it calls, and where the work turns back. The program draws it from `packs/<pack>/flow.json` in the library folder; the panel, the tab in Herdr and README of a public pack show the same picture. You write the description, and only from what the skills say.

1. **The pack.** `skl pack flow <pack>` prints the order that is written now, the mistakes in it, or only the links between the skills. A description that exists is somebody's work: change what the user asks for and what no longer agrees with the skills.
2. **Read the skills of the pack**, every `SKILL.md` and the pages they name for the main path. Usually one skill leads the others: its steps are the steps of the scheme, and the ways it names for work of different size are the routes. Done when each step you are going to draw has a line in a skill that you can name. When no skill leads and the texts name no order, tell the user so and leave the picture of links: an invented order teaches people a wrong one.
3. **Write** `packs/<pack>/flow.json`:

   ```json
   {
     "format": 1,
     "routes": [
       { "id": "full", "name": { "en": "Full", "ru": "Полный" }, "about": { "en": "everything that is not a small change", "ru": "всё, что не маленькая правка" } },
       { "id": "small", "name": { "en": "Small", "ru": "Малый" } }
     ],
     "steps": [
       { "id": "build", "name": { "en": "Write a test, then the code", "ru": "Написать тест, потом код" }, "who": "agent", "skills": ["tdd"] },
       { "id": "review", "name": { "en": "Read the code with fresh eyes", "ru": "Прочитать код свежим взглядом" }, "who": "subagent", "skills": ["code-review"], "routes": ["full"],
         "back": { "to": "build", "when": { "en": "a mistake is found", "ru": "нашлась ошибка" } } },
       { "id": "word", "name": { "en": "Say “merge it”", "ru": "Сказать «вливай»" }, "who": "person", "if": { "en": "the project waits for your word", "ru": "проект ждёт твоего слова" } }
     ]
   }
   ```

   - Steps stand in the order of work, one step in one line of the file. `who` is `agent`, `subagent` or `person`: the user who reads the picture.
   - `name` says what is done, in words a newcomer understands, up to 60 characters. The names of skills stand in `skills`, as the pack has them; a step may have none.
   - The leading skill stands in the first step of every route.
   - `if`: the step happens only then. It is drawn after the word “If” («Если»), so start with a small letter and leave that word out. `routes`: the step is only on these routes; without it, on all of them.
   - `back`: `to` an earlier step, `when` it happens. `next`: a jump over steps to a later one. One of each for a step, and the step it leads to is on the same routes. Two routes do one thing differently, and others return to it → one step with a name true for both.
   - A step is worth drawing when the user would notice its absence. Up to twelve on one route are read at a glance; join the small ones.
   - Leave `routes` out of the file when there is one way. A skill outside the main path, such as a first setup or help in a rare case, goes into no step: the picture lists it below by itself.
   - Both languages say the same. What is private in the user's life stays out: the picture becomes public with the pack.
4. **Check.** `skl pack flow <pack>` names each mistake with its line; repeat until it prints the steps. Then compare it with the skills once more: order, who, conditions, returns.
5. **Look.** `skl pack flow <pack> --svg <file>` saves the picture, in a temporary folder; `--route <id>` highlights one route. Open each route in a browser and read it as somebody who has never seen the pack: do the steps follow from each other, does every return lead where the skill says? The command checks the form, this only you can see.
6. **README of the pack**, when `packs/<pack>/README.md` exists: put the pair `<!-- skl:flow -->` and `<!-- /skl:flow -->` where the picture helps the reader, usually under a heading of its own after the words what the pack is for, in the Russian file too. The pair stays empty in the library: the program puts the picture in when it sends the pack.
7. **Show and save.** `skl ui packs/<pack>` opens the picture for the user, with switches between the routes. Name what the skills left unclear, if anything did. The request is the agreement to these files, so save the library at once. Only a pack that has a public repository waits for one more word: the save sends the picture there, so show it first and ask whether it may go.

A renamed or removed skill is changed in the description by the program itself. After an edit of the skill that leads the pack, go through steps 2–5 again.
