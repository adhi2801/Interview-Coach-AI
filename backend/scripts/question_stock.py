"""The stock of ready interview questions (engines/question_stock.py).

    python -m scripts.question_stock --write 20   # has 20 more written for the emptiest shelves, into data/question_stock.json
    python -m scripts.question_stock              # puts the file's questions in the database; safe to repeat

Read what was written before committing it. On 2027-01-01 a close read kept 3 of the 9
that had passed every check, and gpt-oss-120b as a second judge kept all 9."""
import argparse
import json
import random
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from engines import question_check
from engines.question_plan import PEOPLE_SKILLS, PEOPLE_TROUBLES, TROUBLES, Plan, family_of, skills_for

FILE = Path(__file__).parent.parent / "data" / "question_stock.json"
COMPANIES = ("google", "amazon", "meta", "microsoft", "apple", "netflix", "startup")
ROLES = ("Software Engineer", "Backend Engineer", "Frontend Engineer", "ML Engineer", "Staff Engineer", "Systems Architect")
# People start at 1200, which is difficulty 4; these are the levels they meet first.
DIFFICULTIES = (5, 3, 7)
SHELF = ("company", "persona", "family", "skill", "level", "topic")


def saved() -> list[dict]:
    return json.loads(FILE.read_text(encoding="utf8")) if FILE.exists() else []


def emptiest(have: list[dict], count: int) -> list[tuple[str, str, Plan]]:
    """Shelves with the fewest questions, those most people meet first."""
    held = Counter(tuple(row[k] for k in SHELF) for row in have)
    rng, wanted = random.Random(len(have)), []  # noqa: S311
    for rank, difficulty in enumerate(DIFFICULTIES):
        for role in ROLES:
            for skill in skills_for(role):
                for company in COMPANIES:
                    plan = Plan(skill, rng.choice(list(PEOPLE_TROUBLES if skill in PEOPLE_SKILLS else TROUBLES)), difficulty)
                    wanted.append((held[(company, "standard", family_of(role), skill, plan.level, "")], rank, ROLES.index(role), rng.random(), company, role, plan))
    return [(company, role, plan) for *_, company, role, plan in sorted(wanted, key=lambda w: w[:4])[:count]]


def write(count: int) -> None:
    import llm
    from engines.adaptive_difficulty import AdaptiveDifficultyEngine
    from engines.question_writer import QuestionWriter
    from rag.vector_store import QuestionVectorStore

    encode = QuestionVectorStore().embedder.encode
    client, have = llm.make_client(), saved()
    before = len(have)

    def one(job):
        company, role, plan = job
        kept = []
        alike = [row["question"] for row in have if row["skill"] == plan.skill]
        try:
            QuestionWriter(lambda: client, encode).write(plan, feature="question_generate", company=company, role=role,
                                                         style=AdaptiveDifficultyEngine._style(company, "standard"), asked=alike, keep=kept.append)
        except Exception as e:
            print("not written:", type(e).__name__)
        for question in kept:
            if question_check.closest(question, [r["question"] for r in have], encode)[0] < question_check.SAME_QUESTION:
                have.append({"company": company, "persona": "standard", "family": family_of(role), "skill": plan.skill, "level": plan.level,
                             "topic": "", "question": question})

    with ThreadPoolExecutor(3) as pool:
        list(pool.map(one, emptiest(have, count)))
    FILE.write_text(json.dumps(have, indent=1, ensure_ascii=False) + "\n", encoding="utf8")
    print(f"{len(have) - before} written, {len(have)} in the file")


def load() -> None:
    from database import db_session
    from models import QuestionStock
    with db_session() as db:
        there = {(row.company, row.family, row.question.get("question")) for row in db.query(QuestionStock)}
        new = [row for row in saved() if (row["company"], row["family"], row["question"]["question"]) not in there]
        db.add_all(QuestionStock(**row) for row in new)
        db.commit()
    print(f"question stock: {len(new)} added, {len(there)} were there")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", type=int, default=0, metavar="N")
    args = ap.parse_args()
    write(args.write) if args.write else load()
