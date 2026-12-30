# backend/engines/aptitude_plan.py
# Which aptitude question comes next, and what a finished test shows.
#
# The level goes up half a step after a right answer and down a whole one after
# a wrong one. It settles where two in three are right (0.5 x 2 = 1 x 1). That is
# a plain staircase, not a calibrated test: our levels are set by how a question
# is built, and haven't been checked against real answers yet.

from __future__ import annotations

import hashlib
import json
from collections import Counter

from engines.aptitude import KINDS, MISTAKES, SECTIONS, make

UP, DOWN, START = 0.5, 1.0, 2.0
SECONDS_EACH = 75


def fingerprint(question: dict) -> str:
    """The same for two questions that read the same, whatever made them."""
    said = json.dumps([question["stem"], question.get("code"), question.get("table")], ensure_ascii=False)
    return hashlib.sha256(said.encode()).hexdigest()[:16]


def is_right(asked: dict) -> bool:
    return asked["choice"] == asked["answer"]


def ability(history: list[dict], section: str) -> float:
    level = START
    for asked in history:
        if asked["section"] == section:
            level = min(5.0, max(1.0, level + (UP if is_right(asked) else -DOWN)))
    return level


def next_question(history: list[dict], sections: list[str], seen: set[str], seed: int) -> dict:
    """Sections take turns; within one, the type asked least so far comes next."""
    section = sections[len(history) % len(sections)]
    used = Counter(asked["kind"] for asked in history)
    kinds = [k for k, (s, _, _) in KINDS.items() if s == section]
    kinds.sort(key=lambda k: (used[k], hashlib.sha256(f"{seed}:{k}".encode()).digest()))
    level = int(ability(history, section) + 0.5)
    for kind in kinds:
        for n in range(40):
            question = make(kind, level, seed + n)
            if fingerprint(question) not in seen:
                return question
    return question  # everything at this level has been seen; a repeat is better than nothing


def summary(history: list[dict]) -> dict:
    """What the answers show. No percentile: there is nobody to compare with yet."""
    by_section = []
    for section in SECTIONS:
        mine = [a for a in history if a["section"] == section]
        if mine:
            by_section.append({"section": section, "right": sum(map(is_right, mine)), "of": len(mine), "level": ability(history, section)})
    slips = Counter(a["mistakes"][a["choice"]] for a in history if a["choice"] is not None and not is_right(a))
    answered = [a for a in history if a["choice"] is not None]
    sure = [a for a in answered if a["sure"]]
    unsure = [a for a in answered if not a["sure"]]
    return {
        "right": sum(map(is_right, history)), "of": len(history), "skipped": len(history) - len(answered), "sections": by_section,
        "mistakes": [{"id": m, "text": MISTAKES[m], "times": n} for m, n in slips.most_common(3)],
        "sure": {"right": sum(map(is_right, sure)), "of": len(sure)}, "unsure": {"right": sum(map(is_right, unsure)), "of": len(unsure)},
        "seconds_each": round(sum(a["seconds"] for a in history) / len(history)) if history else 0,
    }
