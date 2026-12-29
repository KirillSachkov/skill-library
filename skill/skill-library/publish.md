# Making a pack public

The skills of a pack go to a repository of its own that everybody can read, and what was sent once stays in its history. Two things here are the user's: the address and the consent. Find out and prepare the rest yourself, and bring them one message with the plan and one question.

1. **The pack.** `skl pack` lists the packs and the addresses of the published ones. “This pack” is the one the talk is about, or the only one. A pack that has an address is only sent again: go to step 5 without `--to`.
2. **The address.** The user's words, or your proposal: `<login>/<pack>`, the login from `gh api user --jq .login`. Ask for it now only when there is no login; otherwise it waits for the question at the end: up to the consent nothing leaves this computer.
3. **Read the skills of the pack**, every file. The check in the plan knows keys, paths, addresses and the names of projects; what is private in this user's life only you can notice: names of people and clients, inner addresses, prices, agreements. Keep the list for step 5. The plan names words it did not look for, and files it cannot look into, as PDF and archives: look at them here too.
4. **README.** Write `packs/<pack>/README.md` in English and `packs/<pack>/README.ru.md` in Russian in the library folder, saying the same; the Russian one has Russian headings, `[English](README.md) · Русский`, and says «ты» as the program's parts do. The request to publish covers these two files; when the user decides against it, delete them. The reader sees the pack for the first time: what it helps to do, when to take it, and two or three requests to say to the agent word for word. Between the marks the program writes by itself, so leave them empty and keep all five. `flow` is the scheme of the pack: it stays empty until the order is described, [flow.md](flow.md) says how. Offer it when one skill of the pack leads the others:

   ```markdown
   # <pack>

   English · [Русский](README.ru.md)

   <what it is for, when to take it>

   <!-- skl:flow -->
   <!-- /skl:flow -->

   ## Start

   <requests to the agent>

   ## Skills

   <!-- skl:skills -->
   <!-- /skl:skills -->

   ## Install

   <!-- skl:install -->
   <!-- /skl:install -->

   ## Update

   <!-- skl:update -->
   <!-- /skl:update -->

   ## Authors and license

   <!-- skl:authors -->
   <!-- /skl:authors -->
   ```

5. **Plan.** `skl pack publish <pack> --to <owner/repo>`. When it is stopped, it names every reason:
   - A finding is a place in a file that should not become public. Show the user each one, with its file and line, and what you propose: correct the text for everybody; keep it at home and give the public another text (below); or let it out as it is. A line that is useful to the user at home calls for another text. `--accept` lets out everything the last plan has shown, so it follows only the user's word about these very places; what is new since then stops the sending again. A real key is taken out of the text, and the user is told to replace it.
   - A skill that another one needs, or one whose author gives no license to pass it on: `skl pack add` and `skl pack drop` change what becomes public, so the user chooses.
   - A skill that somebody else has written, or may have, or whose folder came into the library by hand, so that nobody knows whose it is. The user knows that it is their own or may be passed on: let it out. Otherwise the author's one takes its place, in this order:

     ```sh
     skl pack drop <pack> <skill> --apply
     skl get <owner/repo>@<skill>
     skl pack add <pack> <owner/repo>@<skill> --apply
     ```
   - A skill that came from a folder of this computer: the same two ways. Let out, it goes as the user's own, and the folder is named nowhere.
   - A skill whose public text is gone: the common text would go in its place. `skl variant <skill> public --apply` makes a text for everybody again; leave in it only what is for everybody.
   - A skill whose `SKILL.md` Git of the library ignores: the plan names the rule, or the list `hidden` in `skills.lock.json`. Ask whether the skill is meant for others: take the rule or the list of this skill out, or `skl pack drop` it.
   - A file that Git hides in a project. Not for others: write it down in `hidden` of `skills.lock.json`, as the plan says, and it stays on this computer. For everybody: let it out. A file that stays and should go: `!` before its name in `hidden`.
   - An address with a password in it: `skl pack publish <pack> --to <address without it>`; any other written address: `skl doctor --apply`. Then tell the user to replace the password, it stands in the history of the library.
   - There is no repository and the program cannot create it: give the user the link from the answer.

   What you have noticed in step 3 is shown beside the findings, with the same three ways out.
6. **Ask.** Show the address, who will be able to read it, the name and mail on the commit, the skills with their authors, the license (MIT; another text with `--license <file>`), and each place with the way out you recommend. Then one question: publish at this address, with these changes? End your turn there.
7. **Send.** Make the agreed changes and run the plan again. Only what the user has agreed to stands in it: repeat it with `--apply`. Something new: show it and ask. Done when the command says that it was sent: give the user the link. Then save the library, as after any change.

## Later

- **It follows the library.** `skl save --apply` also sends every published pack that has changed; its plan names them. A pack that is stopped stays behind and the library is saved: go through steps 5–7 for it. `skl pack publish <pack> --apply` sends one now, also when the library lives inside a project.
- **Another text for the public.** `skl variant <skill> public --apply`, then edit `skills/<skill>@public`: it goes out under the plain name, the user's own places keep theirs. Later changes of the common text come to it with `skl update`.
- **Somebody has changed the repository.** The plan names the files and where each lives in the library. Show the difference. Needed: take the text there and send. Not needed: the commit is reverted in the repository. Sent from the user's other computer: `skl pull` first.
- **Stop.** `skl pack publish <pack> --off`. The repository stays, only its owner deletes it.
