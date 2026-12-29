---
name: pipeline
description: "Carry a change of this project's program, not of the content it holds, from the owner's words to the result. Use for every assignment to build, fix, merge or release: «сделай», «исправь», «вливай», «выпусти», «ок, реализуй» after a discussion, and to resume such work."
---

# Pipeline

The owner gives a task and gets its result; everything between is yours to decide. This page holds the finish line, the limits and the way to people. How code is written belongs to `implement`, for a spec to `implement-spec`.

Read `docs/agents/project-settings.md` first: it wins over this page, and this page wins over other skills. No settings yet → `setup-project`. A choice the task leaves open is made by `docs/agents/compass.md`, the project's goal and principles: take the first principle that fits and name it in the report; none fits → what is easiest to undo. [When to ask](owner-gate.md) lists the exceptions.

## Where the task ends

The row "Merge" of the settings names the usual end, the owner's words change it for one task and its fixes. They change only the end: review and proof stay. Where the settings let a release wait for «выпусти», «вливай» ends at Merged.

| End | Meaning | Words |
| --- | --- | --- |
| **Live** | Merged, released, checked where people use it | «вливай», «выпусти» |
| **Show** | Everything before the merge is done, the owner looks | «сначала покажи», «не вливай» |
| Merged | On the main branch, its Issue `waiting`: «выпуск ждёт» | «влей, но не выпускай» |
| Answer | No code | «обсудим», «спланируй» |

A task that grew out of a discussion moves to [a new thread](new-thread.md), unless it takes a few minutes or the owner says «здесь». Work too big for one context → [a queue or a spec](spec.md).

## Steps

One agent leads and writes the code; only a spec has implementers. Reviewers and verifiers start fresh, judge and change nothing.

1. **Task.** Take the Issue or file it, set `in-progress`. Its «Что должно работать», three to seven results a user can see or repeat, is the finish line; whatever the task follows, such as another program, is named at a fixed version. Copy it into [the task card](#task-card) and estimate the [size](#size).
2. **Build** with `implement` in the workplace of the settings, from the fresh main branch. A costly choice you doubt → first the cheapest try that could prove it wrong. Which tests to keep → [tests.md](tests.md), a change of CI → [ci.md](ci.md).
3. **Look.** Start the program, do the main action of the change and see its result.
4. **Review**, the one `implement` ends with: `code-review` against the main branch, the Issue as its spec. The Spec reviewer also names every line of [when to ask](owner-gate.md) that applies.
5. **Checks** of the settings, green on the last commit. PR → [pull-request.md](pull-request.md).
6. **Verify**, beside CI but after checks that run in this folder, when the change reaches the running program: one subagent with `verify-app` or the skill the settings name. Give it the Issue, the SHA and the folder, and leave the folder alone until it returns.
7. **Show**, when that is the end or the reviewer named a reason to ask; otherwise go on. Set `waiting`, push the branch, and write in the chat and on the Issue: where to look, with pictures; what differs from the task; what you decided that is hard to undo; what was not checked; the question, if any.
8. **Deliver.** The project keeps a version and a changelog → add them first. PR: `land.py merge`. Main: bring in the fresh main branch, repeat step 5 if it moved, push. After a conflict judge again what it touched. A red main branch comes before any other work.
9. **Release** by [release.md](release.md) what people use.
10. **Finish.** Close the Issue, unless its release waits; remove what the task made, the card included; report: what works, what was not checked, where to look.

## Task card

`task.md` in the git folder, `git rev-parse --git-path task.md`, is your memory outside the chat; a hook gives it back after a compaction. Another live thread's card lies there → take a worktree of your own; the project has one checkout → wait. Keep the card under a page and true after every proved line and every round:

```markdown
Issue: <link> · Thread: <title> · End: Live · Size: Small · Rounds: 1
Queue: <the next Issues in order, for a queue>
- [x] <line of «Что должно работать»> – <its proof>
- [ ] <line>
Decided: <what the next reader could not guess>. Failed: <what was tried>
Next: <one step>
```

## Limits

- **Done is done.** Every line proved → deliver, even when more could be better: that is an Issue `idea`. A round that proved no line and closed no finding is a failed round.
- **One round.** Fix all findings of steps 4–6 in one pass; one reviewer reads the difference, and only what failed or was touched is proved again. A judgement call of a reviewer never opens a round.
- **A fix that fails its recheck** means a wrong approach: name the cause, change the approach and take one more round. That fails too → step 7 with what was tried and what you recommend.
- **Scope is frozen.** A finding belongs here when it breaks a line of the Issue or this change caused it, and always when it loses data, shows it to the wrong person, opens access or takes money. Any other becomes an Issue `idea`.
- **Waiting costs nothing.** Let the end of a long command wake you and read its result once. An observation longer than an hour becomes its own Issue: its line is reported as unproved and holds up nothing. A stand another session holds is a wait, not a failure.
- **One task, one thread.** The next of a queue starts in a fresh one as soon as this one is live. It is shown → the queue goes on only with a task that does not build on it. A third compaction → [go on in a fresh thread](new-thread.md#go-on-in-a-fresh-thread).

## Size

The row "Stage" of the settings comes first. **Draft**, a program nobody depends on yet: a task branch merged without a PR, one local check command, no CI, and a working main branch is the release. **In use**: a PR where the settings say so, CI, releases and a way back. A draft moves up with its first real user or the first data that cannot be made again: propose it in the report.

Judge again by the whole diff before step 4 and name the size in the report.

- **Text** outside the running program, except instructions of agents, which one reviewer reads: no Issue, no subagents. Read the diff, then 5 and 7–10, reporting in the chat only.
- **Small**, the usual size: one subagent does 4 and 6 together.
- **Full**, two reviewers and a verifier: money and prices; legal wording; sign-in, roles and who sees what; personal data and data that cannot be made again; contracts other programs rely on; mass messages; a release script; a change across several parts of the program. A draft takes it only for real money and other people's data.
