"""
Reads verified_problems.json (produced by generate_coding_problems.py) and
inserts each problem into your real database — into the CodingProblem and
CodingTestCase tables.

HOW TO USE:
1. Make sure verified_problems.json is in backend/data/
2. Run: python -m scripts.seed_verified_problems
   or:  python -m scripts.seed_verified_problems verified_problems_pack2.json
   or:  python -m scripts.seed_verified_problems all   (every data/verified_problems*.json;
        the container runs this on start, so a new pack reaches the database on deploy)
   (packs 2 and 3 are built and cross-checked by build_problem_pack.py)
3. It will print each problem as it's inserted, and skip any that already
   exist (matched by slug) so it's safe to run more than once. An existing
   problem whose statement, solution or tests were corrected in the file is
   brought up to date: a wrong test would go on failing right answers.

This uses your existing database.py / models.py — same DB connection your
app already uses. It writes real rows to your real Postgres database.
"""

import json
import sys
from database import SessionLocal
from models import CodingProblem, CodingTestCase
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def test_rows(problem_id, cases):
    # The first 2 are visible (used by "Run"), the rest hidden (used by "Submit")
    return [CodingTestCase(problem_id=problem_id, input_data=tc.get("input", ""), expected_output=tc.get("expected_output", ""),
                           is_hidden=0 if i < 2 else 1) for i, tc in enumerate(cases)]


def repair(db, row, p) -> bool:
    """Brings a stored problem in line with the file. True if anything changed."""
    changed = False
    for column, field in (("description", "description"), ("input_format", "input_format"), ("output_format", "output_format"),
                          ("constraints", "constraints"), ("reference_solution", "python_solution")):
        if p.get(field) and getattr(row, column) != p[field]:
            setattr(row, column, p[field])
            changed = True
    cases = p.get("test_cases", [])
    stored = db.query(CodingTestCase).filter(CodingTestCase.problem_id == row.id).order_by(CodingTestCase.id).all()
    if cases and [(t.input_data, t.expected_output) for t in stored] != [(c.get("input", ""), c.get("expected_output", "")) for c in cases]:
        for t in stored:
            db.delete(t)
        db.flush()
        db.add_all(test_rows(row.id, cases))
        changed = True
    return changed


def main(path="verified_problems.json"):
    if path == "all":
        for pack in sorted(DATA_DIR.glob("verified_problems*.json")):
            main(str(pack))
        return
    # A bare file name is looked up in backend/data/.
    if not Path(path).exists():
        path = DATA_DIR / Path(path).name
    with open(path, "r", encoding="utf-8") as f:
        problems = json.load(f)

    if not problems:
        print("No problems found in verified_problems.json — nothing to seed.")
        return

    db = SessionLocal()
    inserted_count = 0
    skipped_count = 0
    updated_count = 0

    try:
        for p in problems:
            slug = p.get("slug")
            if not slug:
                print(f"Skipping '{p.get('title', 'untitled')}' — missing slug.")
                continue

            existing = db.query(CodingProblem).filter(CodingProblem.slug == slug).first()
            if existing:
                if repair(db, existing, p):
                    db.commit()
                    print(f"UPDATED to match the file: {slug}")
                    updated_count += 1
                else:
                    print(f"SKIPPED (already exists): {slug}")
                skipped_count += 1
                continue

            # Build the starter_code JSON blob using the 4 language stubs
            starter_code = {
                "python": p.get("starter_code_python", ""),
                "javascript": p.get("starter_code_javascript", ""),
                "cpp": p.get("starter_code_cpp", ""),
                "java": p.get("starter_code_java", ""),
            }

            # Input/output format and constraints have their own columns (the
            # coding room shows them as separate panels), so the description
            # stays just the problem statement.
            full_description = p.get("description", "")

            problem_row = CodingProblem(
                slug=slug,
                title=p.get("title", "Untitled Problem"),
                description=full_description,
                starter_code=starter_code,
                difficulty=p.get("difficulty", 5),
                topics=[p.get("category", "general")],
                companies=p.get("companies", []),
                input_format=p.get("input_format"),
                output_format=p.get("output_format"),
                constraints=p.get("constraints"),
                time_complexity_target=p.get("time_complexity_target"),
                space_complexity_target=p.get("space_complexity_target"),
                reference_solution=p.get("python_solution"),
            )
            db.add(problem_row)
            db.flush()  # get problem_row.id without committing yet

            test_cases = p.get("test_cases", [])
            db.add_all(test_rows(problem_row.id, test_cases))

            db.commit()
            print(f"INSERTED: {slug}  ({p.get('title')})  —  {len(test_cases)} test cases")
            inserted_count += 1

    except Exception as e:
        db.rollback()
        print(f"ERROR during seeding, rolled back: {e}")
        raise
    finally:
        db.close()

    print("\n" + "=" * 60)
    print(f"DONE. Inserted {inserted_count} new problems, skipped {skipped_count} duplicates "
          f"({updated_count} of them updated).")
    print("=" * 60)


if __name__ == "__main__":
    main(*sys.argv[1:2])