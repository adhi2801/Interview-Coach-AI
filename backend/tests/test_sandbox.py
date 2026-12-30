"""Candidates' code on our own server (sandbox/): that it runs like the judge,
and that a program can't reach anything but its own input and output."""

import json
import os
from pathlib import Path

import httpx
import pytest

import code_executor
import sandbox
from circuit_breaker import CircuitOpen
from tests.test_code_executor import CASES, executor_with

FILES = Path(sandbox.__file__).resolve().parent / "files"
DATA = Path(__file__).resolve().parents[1] / "data"
pytestmark = pytest.mark.skipif(not (FILES / "python.cwasm").exists() and not os.getenv("CI"), reason="run `python -m sandbox.fetch` first")


@pytest.fixture(autouse=True)
def on(monkeypatch):
    monkeypatch.setattr(sandbox, "HOME", FILES)


def one(code, text="", language="python"):
    return sandbox.run(code, language, [text])[0]


@pytest.mark.parametrize("code", [
    "print(sum(map(int, input().split())))",
    "import sys\nprint(sum(int(x) for x in sys.stdin.buffer.read().split()))",
    "print(sum(map(int, open(0).read().split())))",
    "def main():\n    print(sum(map(int, input().split())))\nif __name__ == '__main__':\n    main()",
])
def test_python_reads_its_input_each_usual_way(code):
    assert [r.stdout for r in sandbox.run(code, "python", ["1 2", "4 5"])] == ["3\n", "9\n"]


def test_failures_read_as_they_do_on_the_judge():
    wrong = one("x = 1\nprint(y)")
    assert not wrong.ok and 'File "main.py", line 2' in wrong.stderr and "NameError" in wrong.stderr
    assert "SyntaxError" in one("def f(:").stderr
    assert one("import sys\nsys.exit(3)").stderr == "Exited with code 3"
    assert one("def f(n): return f(n + 1)\nf(0)").stderr.rstrip().endswith("RecursionError: maximum recursion depth exceeded")
    assert one("import sys\nsys.setrecursionlimit(10**6)\ndef f(n): return n and 1 + f(n - 1)\nprint(f(20000))").stdout == "20000\n"


@pytest.mark.parametrize("name,code", {
    "our secrets": "import os\nassert not [k for k in os.environ if not k.startswith('PYTHON')], os.environ\nprint(open('/proc/self/environ').read())",
    "our files": f"print(open({str(DATA / 'verified_problems.json')!r}).read()[:50])",
    "files by climbing out": "print(open('/work/../../../../../../etc/passwd').read())",
    "files through a link": "import os\nos.symlink('/etc/passwd', '/work/x')\nprint(open('/work/x').read())",
    "the library": "open('/lib/python3.14/heapq.py', 'w').write('')",
    "its own folder": "open('/work/notes', 'w').write('for the next run')",
    "the network": "import socket\nsocket.create_connection(('1.1.1.1', 80), 2)\nprint('connected')",
    "other programs": "import subprocess\nprint(subprocess.run(['id'], capture_output=True))",
    "machine code": "import ctypes\nprint(ctypes.CDLL(None))",
}.items())
def test_a_program_cannot_reach(name, code):
    ran = one(code)
    assert not ran.ok and not ran.stdout, (name, ran)
    assert "Error" in ran.stderr


def test_memory_and_output_are_capped():
    assert "MemoryError" in one("a = []\nwhile True: a.append(bytes(10**7))").stderr
    flood = one("while True: print('x' * 1000)")
    assert "more than 1 MB" in flood.stderr and len(flood.stdout) <= 2**20


def test_time_is_up_for_loops_and_for_sleepers_and_the_next_input_still_runs(monkeypatch):
    monkeypatch.setattr(sandbox, "CASE_S", 1.5)
    code = "import time\nwhat = input()\nif what == 'loop':\n    while True: pass\nif what == 'sleep': time.sleep(600)\nprint(what)"
    got = sandbox.run(code, "python", ["loop", "sleep", "fine"])
    assert [(r.timed_out, r.stdout) for r in got] == [(True, ""), (True, ""), (False, "fine\n")]
    assert got[1].stderr == "Time limit exceeded"

    monkeypatch.setattr(sandbox, "TOTAL_S", 5)
    got = sandbox.run(code, "python", ["sleep"] * 6)
    assert len(got) == 6 and all(r.timed_out for r in got) and "Not run" in got[-1].stderr


def test_nothing_is_left_for_the_next_input():
    assert [r.stdout for r in sandbox.run("import sys\nprint(getattr(sys, 'seen', 0))\nsys.seen = 1", "python", ["", ""])] == ["0\n", "0\n"]


def test_our_solutions_pass_every_test_here():
    problems = [p for f in sorted(DATA.glob("verified_problems*.json")) for p in json.loads(f.read_text(encoding="utf-8"))]
    for p in problems[::12]:
        got = code_executor.CodeExecutor().run_test_cases(p["python_solution"], "python", p["test_cases"])
        assert [r.passed for r in got] == [True] * len(p["test_cases"]), (p["slug"], next(r for r in got if not r.passed))


JS = "const all = {read}; let s = 0; for (const x of all.split(/\\s+/).filter(Boolean)) s += Number(x); console.log(s);"


@pytest.mark.parametrize("code", [
    JS.format(read="require('fs').readFileSync('/dev/stdin', 'utf8')"),
    JS.format(read="require('node:fs').readFileSync(0).toString()"),
    "const rl = require('readline').createInterface({ input: process.stdin }); const got = []; rl.on('line', (l) => got.push(l));"
    "rl.on('close', () => console.log(got.join(' ').split(' ').map(Number).reduce((a, b) => a + b)));",
    "let s = ''; process.stdin.on('data', (d) => (s += d)); process.stdin.on('end', () => process.stdout.write(String(s.split(/\\s+/).map(Number).reduce((a, b) => a + b))));",
])
def test_javascript_reads_its_input_each_usual_way(code):
    ran = one(code, "1 2\n3", "javascript")
    assert ran.ok and ran.stdout.strip() == "6", ran


def test_javascript_errors_name_the_line_and_it_reaches_nothing_either():
    wrong = one("let a = 1;\nnope();", language="javascript")
    assert not wrong.ok and "nope" in wrong.stderr and "main.js:2" in wrong.stderr
    for code in ("console.log(std.loadFile('/etc/passwd').length)", "console.log(std.getenviron().PATH.length)", "os.exec(['id']); console.log(1)"):
        assert not one(code, language="javascript").ok, code


# ---------- which of the two runs it ----------

def judge(answer):
    calls = []

    def handler(request):
        calls.append(request)
        return answer(request)
    return executor_with(handler), calls


def off(_):
    return httpx.Response(403, json={"message": "You are not subscribed to this API."})


def test_python_never_leaves_the_server_and_javascript_comes_here_when_the_judge_is_off():
    ex, calls = judge(off)
    code = "print(sum(map(int, input().split())))"
    assert [r.passed for r in ex.run_test_cases(code, "python", CASES)] == [True, True] and not calls
    assert ex.run_code(code, "python", "2 3").stdout == "5\n" and not calls
    js = JS.format(read="require('fs').readFileSync('/dev/stdin', 'utf8')")
    assert [r.passed for r in ex.run_test_cases(js, "javascript", CASES)] == [True, True] and calls
    with pytest.raises((code_executor.CodeRunnerUnavailable, CircuitOpen)):
        ex.run_test_cases("int main() {}", "cpp", CASES)


def test_what_a_sandbox_lacks_is_the_judges_to_decide():
    code = "import threading\nthreading.Thread(target=print, args=(3,)).start()"
    ex, calls = judge(off)
    assert "can't start new thread" in ex.run_code(code, "python").stderr and calls  # no judge: at least say why
