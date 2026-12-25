# backend/engines/question_plan.py
# Decides what the next question tests before a word of it is written: the
# skill, the kind of trouble it puts the candidate in, and what an answer at
# this level has to show. The model writes the question; it does not choose
# these, or it returns to the same few favourites.

from __future__ import annotations

import random
from dataclasses import dataclass

# What each difficulty (1-10) asks of an answer. Harder means a deeper
# decision, not a longer question.
LEVELS = (
    (3, "early-career", "One component with modest scale and every requirement stated. A good answer gets the main path right, "
                        "handles one failure or edge case, and says why it chose that approach over one alternative."),
    (6, "mid-level", "One system with two or three parts and one requirement left open for the candidate to notice. A good answer "
                     "weighs two workable designs against the stated numbers and says what breaks first."),
    (8, "senior", "Requirements that pull against each other, so no design satisfies all of them. A good answer decides what to "
                  "give up and defends it, estimates the load, and plans for partial failure and for rolling the change out."),
    (10, "staff", "An ambiguous problem across several teams or systems, where the obvious solution fails for a reason in the "
                  "facts given. A good answer reframes the problem, sequences the work, and names the risk it accepts."),
)

TROUBLES = {
    "failure": "something is failing in production and the evidence given is partial or points the wrong way",
    "growth": "one specific number grows a hundredfold and the current approach stops working",
    "migration": "a live system has to be changed without stopping it or losing data",
    "conflict": "two stated goals cannot both be met in full",
    "bad_data": "the data arrives late, twice, out of order or wrong",
    "limit": "a hard budget of money, memory, time or people rules out the usual solution",
    "misuse": "someone uses the system in a way its designers did not intend",
    "inherited": "an existing design with a real reason behind it has to be defended or replaced",
}
PEOPLE_TROUBLES = {
    "disagreement": "a disagreement with someone more senior who has a good point",
    "missed": "a commitment that is going to be missed, and people who don't know it yet",
    "ownership": "a problem that belongs to nobody and is getting worse",
    "bad_news": "telling people something they don't want to hear, with facts that are still uncertain",
    "standards": "shipping now against doing it properly, where both choices hurt someone",
    "own_mistake": "a mistake of the candidate's own that others are paying for",
}
PEOPLE_SKILLS = {"behavioral", "leadership", "communication"}

_GENERAL = ("system_design", "algorithms", "databases", "behavioral", "concurrency", "data_structures", "security", "communication")
ROLE_SKILLS = (
    ("ml", ("machine_learning", "system_design", "databases", "behavioral", "algorithms", "communication")),
    ("machine", ("machine_learning", "system_design", "databases", "behavioral", "algorithms", "communication")),
    ("frontend", ("system_design", "concurrency", "behavioral", "data_structures", "security", "communication", "networking")),
    ("staff", ("system_design", "distributed_systems", "leadership", "databases", "security", "communication", "concurrency")),
    ("architect", ("system_design", "distributed_systems", "leadership", "databases", "security", "communication", "networking")),
    ("backend", ("system_design", "databases", "concurrency", "behavioral", "distributed_systems", "security", "algorithms")),
)


@dataclass(frozen=True)
class Plan:
    skill: str
    trouble: str  # a key of TROUBLES or PEOPLE_TROUBLES
    difficulty: int

    @property
    def about_people(self) -> bool:
        return self.skill in PEOPLE_SKILLS

    @property
    def situation(self) -> str:
        return (PEOPLE_TROUBLES if self.about_people else TROUBLES)[self.trouble]

    @property
    def level(self) -> str:
        return level_of(self.difficulty)[0]

    @property
    def bar(self) -> str:
        return level_of(self.difficulty)[1]


def level_of(difficulty: int) -> tuple[str, str]:
    return next((name, bar) for top, name, bar in LEVELS if difficulty <= top)


def skills_for(role: str) -> tuple[str, ...]:
    return next((skills for word, skills in ROLE_SKILLS if word in role.lower().split()), _GENERAL)


def choose(role: str, difficulty: int, asked: list[dict], *, skill: str | None = None, rng: random.Random | None = None) -> Plan:
    """The skill and trouble this person has met least and longest ago.
    `asked` is every earlier question, oldest first."""
    rng = rng or random.Random()  # noqa: S311  (variety, not a secret)

    def least_met(options, key):
        met = [q.get(key) for q in asked]

        def staleness(option):
            last = max((i for i, m in enumerate(met) if m == option), default=-1)
            return met.count(option), last, rng.random()
        return min(options, key=staleness)

    skill = skill or least_met(skills_for(role), "category")
    kinds = PEOPLE_TROUBLES if skill in PEOPLE_SKILLS else TROUBLES
    return Plan(skill, least_met(kinds, "trouble"), difficulty)
