# A spec

Most work too big for one context is a **queue**: tasks that each reach people by themselves, built one after another, each in a fresh thread. A spec is for parts that make sense only together.

It is written where the discussion took place, built by subagents, delivered once as a whole. A new program starts with the thinnest version the owner can use on real data, as a task of its own; what comes next is chosen after they used it.

**Write.** The assignment is the approval `to-spec` and `to-tickets` ask for: publish what you recommend and show the breakdown. The spec is one Issue that ends with «Что должно работать» for the whole; the tickets are its sub-issues with their own lists and native blocking links. Each ticket is a finished result, small enough for one context. A spec the owner brings goes into an Issue as it is. One ticket came out → it is a single task.

**Build** with steps 1–6 of `implement-spec` on an integration branch, in place of step 2.

- The brief of an implementer: its ticket, the spec, the settings, `testing.md`. It runs the checks of what it changed.
- Up to three at once, and only for parts that share neither files nor what the settings call shared. Otherwise one after another.
- A correction goes into the ticket, not into messages.
- Merge a finished ticket yourself, run the checks, bring in the main branch, and note the commit in the ticket: a broken-off session goes on from these notes. The project delivers with a rebase → keep the branch linear.

**Deliver** from step 3 of [SKILL.md](SKILL.md), in the size of the whole. Findings go to one fresh implementer in one pass. One PR for the whole spec, a draft until the merge. Tickets and the spec close at step 10; until then a ticket with its merged commit noted counts as closed for those it blocks.
