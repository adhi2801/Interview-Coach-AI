# backend/engines/question_stock.py
# Questions that passed every check are kept for the next person they fit, so
# most people don't wait for one to be written and the day's free AI allowance
# goes on marking answers. Only questions written from a plan are kept, never
# one built on somebody's answer or their code; nobody is given one that is
# like any they have had.

from __future__ import annotations

import random

import numpy as np
import structlog

from database import db_session
from engines.question_check import SAME_QUESTION, text_of
from engines.question_plan import Plan, family_of
from models import QuestionStock

logger = structlog.get_logger()

LOOKED_AT = 40  # the newest that fit
REMEMBERED = 60  # earlier questions a person's new one is compared with


def _shelf(plan: Plan, company: str, persona: str, role: str, topic: str) -> dict:
    return {"company": company.lower(), "persona": persona, "family": family_of(role), "skill": plan.skill, "level": plan.level, "topic": topic}


def _likeness(ones: list[str], others: list[str], encode) -> np.ndarray:
    vectors = np.asarray(encode([*ones, *others]), dtype=float)
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True) + 1e-12
    return vectors[:len(ones)] @ vectors[len(ones):].T


def _on(shelf: dict) -> list[dict]:
    with db_session() as db:
        rows = db.query(QuestionStock.question).filter_by(**shelf).order_by(QuestionStock.id.desc()).limit(LOOKED_AT).all()
    return [question for (question,) in rows]


def take(plan: Plan, *, company: str, persona: str, role: str, asked: list[dict], encode, topic: str = "") -> dict | None:
    """One that fits and is new to this person, the plan's kind of trouble first; None if there is none.
    Never an error: without the stock the question is written, as before."""
    try:
        fits = _on(_shelf(plan, company, persona, role, topic))
        had = [t for t in (text_of(q) for q in asked[-REMEMBERED:]) if t]
        if fits and had:
            nearest = _likeness([text_of(q) for q in fits], had, encode).max(axis=1)
            fits = [q for q, near in zip(fits, nearest, strict=True) if near < SAME_QUESTION]
        if not fits:
            return None
        planned = [q for q in fits if q.get("trouble") == plan.trouble]
        return {**random.choice(planned or fits), "difficulty": plan.difficulty}  # noqa: S311  (variety, not a secret)
    except Exception as e:
        logger.warning("question_stock_not_read", error_type=type(e).__name__)
        return None


def keep(question: dict, plan: Plan, *, company: str, persona: str, role: str, encode, topic: str = "") -> bool:
    """Stores one that passed every check, unless the shelf has one like it."""
    try:
        shelf = _shelf(plan, company, persona, role, topic)
        there = [text_of(q) for q in _on(shelf)]
        if there and _likeness([text_of(question)], there, encode).max() >= SAME_QUESTION:
            return False
        with db_session() as db:
            db.add(QuestionStock(**shelf, question=question))
            db.commit()
        return True
    except Exception as e:
        logger.warning("question_not_kept", error_type=type(e).__name__)
        return False
