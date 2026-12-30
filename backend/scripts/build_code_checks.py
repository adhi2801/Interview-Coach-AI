"""
Builds data/code_checks.json: what the coding room needs to test a person's
Python harder than the examples do, in their own browser.

  small   about 100 small inputs for each problem, smallest first, with the
          right output. The first one a program gets wrong is the smallest
          input that breaks it. Two different programs agree on every output,
          and no hidden test of the problem is among them.
  growth  a program that builds inputs of any size, and how much slower the
          reference solution gets when the size doubles.

Usage: python -m scripts.build_code_checks      (about a minute)
"""

import ast
import json
import random
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from problem_bank import pack1, pack2, pack3
from problem_bank.large import LARGE, source

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
KEEP = 100
MAX_CHARS = 160  # an input longer than this is no use for finding a mistake by eye
BRUTE_S = 90  # for all of one problem's inputs

# Many inputs in one process: starting Python 200 times would take far longer
# than the runs. Prints one JSON line per input.
RUNNER = r'''
import io, json, sys, time
code, inputs, best_of = json.loads(sys.stdin.read())
out = sys.stdout
program = compile(code, "main.py", "exec")
for text in inputs:
    times = []
    for _ in range(best_of):
        sys.stdin = io.TextIOWrapper(io.BytesIO(text.encode()), encoding="utf-8")
        sys.stdout = io.StringIO()
        t = time.perf_counter()
        try:
            exec(program, {"__name__": "__main__"})
        except SystemExit:
            pass
        times.append(time.perf_counter() - t)
        printed = sys.stdout.getvalue()
        sys.stdout = out
        sys.setrecursionlimit(1000)
    print(json.dumps([printed.strip(), min(times)]), flush=True)
'''


def run_timed(code, inputs, best_of=1, limit=None):
    """[(output, seconds)] in order; shorter than `inputs` if time ran out."""
    try:
        done = subprocess.run([sys.executable, "-c", RUNNER], input=json.dumps([code, inputs, best_of]), capture_output=True, text=True,
                              encoding="utf-8", timeout=limit)
        if done.returncode:
            raise RuntimeError(done.stderr[-600:])
        printed = done.stdout
    except subprocess.TimeoutExpired as e:
        printed = (e.stdout or b"").decode() if isinstance(e.stdout, bytes) else (e.stdout or "")
        printed = printed[:printed.rfind("\n") + 1]
    return [tuple(json.loads(line)) for line in printed.splitlines()]


def run_all(code, inputs):
    return [out for out, _ in run_timed(code, inputs)]


def lines_match(a, b):
    return [x.rstrip() for x in a.split("\n")] == [x.rstrip() for x in b.split("\n")]


def problems():
    """slug -> (reference solution, brute force, seed -> small inputs, hidden inputs)"""
    known = {p["slug"]: p for f in sorted(DATA_DIR.glob("verified_problems*.json")) for p in json.loads(f.read_text(encoding="utf-8"))}
    for p in pack2.P + pack3.P:
        yield p["slug"], known[p["slug"]], p["brute"], (lambda seed, p=p: p["tests"](random.Random(seed)))
    for slug, (small, brute) in pack1.PROOF.items():
        yield slug, known[slug], brute, (lambda seed, small=small: [small(random.Random(seed * 100 + i)) for i in range(10)])


def check(job):
    slug, problem, brute, make = job
    # A generator needs the same input every time: seeded, and never a hidden test.
    hidden = {c["input"].strip() for c in problem["test_cases"][2:]}
    seen = {}
    for seed in range(5000, 5080):
        for text in make(seed):
            if len(text) <= MAX_CHARS and text.strip() not in hidden:
                seen.setdefault(text.strip(), None)
    inputs = sorted(seen, key=lambda t: (len(t), t))
    # Keep every one of the smallest and then a spread, so larger shapes count too.
    if len(inputs) > KEEP:
        first, rest = inputs[:KEEP // 2], inputs[KEEP // 2:]
        inputs = first + [rest[i * len(rest) // (KEEP // 2)] for i in range(KEEP // 2)]
    right, slow = run_all(problem["python_solution"], inputs), run_all_within(brute, inputs)
    for text, a, b in zip(inputs, right, slow, strict=False):
        if not lines_match(a, b):
            return slug, f"disagree on {text!r}: solution {a!r}, brute force {b!r}"
    cases = [{"input": t, "expected_output": out} for t, out in zip(inputs[:len(slow)], right, strict=False)]
    entry = {"small": cases}
    if slug in LARGE:
        make_large, top, unit = LARGE[slug]
        sizes = [max(2, top // 4), max(2, top // 2), top]
        texts = [make_large(random.Random(1), n) for n in sizes]
        ran = run_timed(problem["python_solution"], texts, best_of=3)
        entry["growth"] = {
            "make": ast.unparse(ast.parse(source(slug))),  # without the comments: they say what goes wrong
            "top": top, "unit": unit, "seconds": round(ran[2][1], 3), "doubling": round(max(1.0, (ran[2][1] / max(ran[0][1], 1e-5)) ** 0.5), 2),
        }
    return slug, entry


def run_all_within(code, inputs):
    return [out for out, _ in run_timed(code, inputs, limit=BRUTE_S)]


def main():
    out, failed = {}, []
    with ThreadPoolExecutor(4) as pool:
        for slug, entry in pool.map(check, problems()):
            if isinstance(entry, str):
                failed.append(slug)
                print("FAIL", slug, entry)
                continue
            out[slug] = entry
            grows = entry.get("growth")
            print(f"{slug:<52} {len(entry['small']):>3} small" + (f"  {grows['seconds']:>6} s at {grows['top']:,}, x{grows['doubling']} when doubled" if grows else ""), flush=True)
    if not failed:
        (DATA_DIR / "code_checks.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"\n{len(out)} problems, {sum(len(e['small']) for e in out.values())} small inputs, {len(failed)} failed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
