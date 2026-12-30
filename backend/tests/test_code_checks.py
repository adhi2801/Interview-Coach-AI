"""data/code_checks.json: extra inputs the coding room tests a person's code on."""

import json
import random
from pathlib import Path

import pytest

from problem_bank import pack1
from problem_bank.large import LARGE, source
from scripts.build_code_checks import lines_match, run_all, run_timed
from tests.test_api import client, db_factory, signup  # noqa: F401  (fixtures)

DATA = Path(__file__).resolve().parents[1] / "data"
CHECKS = json.loads((DATA / "code_checks.json").read_text(encoding="utf-8"))
PROBLEMS = {p["slug"]: p for f in DATA.glob("verified_problems*.json") for p in json.loads(f.read_text(encoding="utf-8"))}


def test_every_problem_has_them_and_none_is_a_hidden_test():
    assert set(CHECKS) == set(PROBLEMS)
    for slug, checks in CHECKS.items():
        hidden = {c["input"].strip() for c in PROBLEMS[slug]["test_cases"][2:]}
        small = [c["input"] for c in checks["small"]]
        assert small and not hidden & set(small), slug
        assert small == sorted(small, key=lambda t: (len(t), t)), f"{slug}: not smallest first"


@pytest.mark.parametrize("slug", sorted(pack1.PROOF))
def test_the_first_problems_agree_with_a_second_program(slug):
    problem, (_, brute) = PROBLEMS[slug], pack1.PROOF[slug]
    small = CHECKS[slug]["small"][::4]
    inputs = [c["input"] for c in small] + [c["input"] for c in problem["test_cases"]]
    want = [c["expected_output"] for c in small] + [c["expected_output"].strip() for c in problem["test_cases"]]
    assert all(lines_match(a, b) for a, b in zip(run_all(problem["python_solution"], inputs), want, strict=True))
    slow = run_timed(brute, inputs[:len(small)], limit=60)
    assert len(slow) == len(small) and all(lines_match(a, b) for (a, _), b in zip(slow, want, strict=False))


def test_makers_work_alone_at_every_size_and_say_nothing_about_the_answer():
    for slug, (make, top, _) in LARGE.items():
        sent = CHECKS[slug]["growth"]["make"]
        assert "#" not in sent.replace('"#"', "").replace("'#'", ""), slug
        alone = {}
        exec(sent, alone)  # noqa: S102 - our own source, as the browser runs it
        for n in {2, 3, 8, min(top, 200)}:
            assert alone["make"](random.Random(n), n) == make(random.Random(n), n), (slug, n)
        assert "def make(" in source(slug)


def test_the_route_needs_an_account(client):
    assert client.get("/coding/problems/typo-edit-distance/checks").status_code == 401
    headers, _ = signup(client)
    got = client.get("/coding/problems/typo-edit-distance/checks", headers=headers).json()
    assert got["growth"]["top"] == 1000 and got["small"][0].keys() == {"input", "expected_output"}
    assert client.get("/coding/problems/nope/checks", headers=headers).status_code == 404


def test_a_corrected_problem_reaches_a_database_that_has_the_old_one(db_factory):
    from models import CodingProblem, CodingTestCase
    from scripts import seed_verified_problems as seed
    slug = "network-protocol-migration"
    with db_factory() as db:
        row = CodingProblem(slug=slug, title="Old", description="Old", difficulty=7, reference_solution="print(5)")
        db.add(row)
        db.flush()
        db.add(CodingTestCase(problem_id=row.id, input_data="ab\nbb\n1\nbb", expected_output="2", is_hidden=1))
        db.flush()
        assert seed.repair(db, row, PROBLEMS[slug]) is True
        db.flush()
        cases = db.query(CodingTestCase).filter(CodingTestCase.problem_id == row.id).order_by(CodingTestCase.id).all()
        assert [c.is_hidden for c in cases][:3] == [0, 0, 1]
        assert next(c.expected_output for c in cases if c.input_data == "ab\nbb\n1\nbb") == "1"
        assert seed.repair(db, row, PROBLEMS[slug]) is False
        db.rollback()
