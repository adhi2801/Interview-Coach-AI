# backend/tests/test_try_code.py
# Running code on the candidate's own input: signed in, one run, nothing graded.

from api import services
from code_executor import ExecutionResult

from tests.test_api import client, db_factory, signup, user_elo  # noqa: F401  (fixtures)


def test_code_runs_once_on_the_input_given(client, db_factory, monkeypatch):  # noqa: F811
    seen = []
    monkeypatch.setattr(services.code_executor, "run_code",
                        lambda *args: seen.append(args) or ExecutionResult(stdout="42\n", stderr="", exit_code=0))
    headers, user_id = signup(client)
    before = user_elo(db_factory, user_id)
    body = {"code": "print(42)", "language": "python", "input": ""}  # no input is an input too
    assert client.post("/coding/try", headers=headers, json=body).json() == {"input": "", "actual": "42", "stderr": ""}
    assert seen == [("print(42)", "python", "")]
    assert user_elo(db_factory, user_id) == before
    assert client.post("/coding/try", headers=headers, json={**body, "input": "x" * 10001}).status_code == 422
