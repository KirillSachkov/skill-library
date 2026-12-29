#!/usr/bin/env python3
"""Give the agent its task back after a compaction.

A SessionStart hook of Claude Code and Codex. Both pass JSON on stdin and add what is printed to the
context. Rules fade first when a conversation is compacted, so this prints the task the agent keeps in
`task.md` of the git folder and the limits of the pipeline, and counts the compactions of the thread.
Without that file, or after any other start of a session, it prints nothing.
"""
import json
from pathlib import Path
import re
import subprocess
import sys

HAND_OVER_AFTER = 3
LONGEST_TASK = 6000
MOST_CARDS = 12


def limits():
    text = Path(__file__).with_name("SKILL.md").read_text(encoding="utf-8")
    found = re.search(r"^## Limits\n.*?(?=^## |\Z)", text, re.M | re.S)
    return found.group(0).strip() if found else ""


def count(store, session):
    """The number of compactions of this thread, this one included."""
    try:
        seen = json.loads(store.read_text(encoding="utf-8"))
        seen = seen if isinstance(seen, dict) else {}
    except (OSError, ValueError):
        seen = {}
    number = seen.get(session, 0) + 1 if isinstance(seen.get(session, 0), int) else 1
    store.write_text(json.dumps({**seen, session: number}), encoding="utf-8")
    return number


def cards(folder):
    """The shared git folder and the task cards: the one of this folder, otherwise those of the project's other trees."""
    found = subprocess.run(["git", "-C", folder, "rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"],
                           capture_output=True, text=True, timeout=5)
    if found.returncode:
        return None, []
    here, common = map(Path, found.stdout.split("\n")[:2])
    if (here / "task.md").is_file():
        return common, [here / "task.md"]
    return common, [card for card in (common / "task.md", *sorted(common.glob("worktrees/*/task.md"))) if card.is_file()]


def message(event):
    if event.get("source") != "compact":
        return ""
    common, found = cards(event.get("cwd") or ".")
    if not found:
        return ""
    number = count(common / "task-compactions.json", str(event.get("session_id") or "unknown"))
    parts = [f"The conversation was compacted, {number} in this thread. "
             "A task card below that is not yours → leave it alone. Yours → go on from its next step by the skill `pipeline`."]
    if len(found) == 1:
        parts.append(f"{found[0]}:\n\n{found[0].read_text(encoding='utf-8')[:LONGEST_TASK].strip()}")
    else:
        parts.append("Several cards, read yours:\n" + "\n".join(
            f"- {card}: {card.read_text(encoding='utf-8').strip().splitlines()[0][:200] if card.stat().st_size else 'empty'}"
            for card in found[:MOST_CARDS]))
    parts.append(limits())
    if number >= HAND_OVER_AFTER:
        parts.append("This thread is long enough: each further compaction costs more. Finish the line in hand, commit, "
                     "then hand the task over by “Go on in a fresh thread” in new-thread.md of the skill `pipeline`.")
    return "\n\n".join(parts)


if __name__ == "__main__":
    try:
        text = message(json.load(sys.stdin))
    except Exception as error:  # a hook must never stop the session it helps
        print(f"resume.py: {error}", file=sys.stderr)
        text = ""
    if text:
        print(text)
