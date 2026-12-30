# backend/tests/test_aptitude_engine.py
# The answer key is checked a second way, by solving the question from its own
# words, not from the numbers the generator started with.

import math
import re
from fractions import Fraction as F
from itertools import permutations

import pytest

from engines.aptitude import KINDS, LEVELS, MISTAKES, make
from engines.aptitude_plan import ability, fingerprint, next_question, summary

SEEDS = range(40)
ALL = [(k, lv) for k in KINDS for lv in LEVELS]


def each(kind, seeds=SEEDS):
    for level in LEVELS:
        for seed in seeds:
            yield level, make(kind, level, seed)


def right(q):
    return q["options"][q["answer"]]


def numbers(text):
    return [F(n.replace(",", "")) for n in re.findall(r"\d[\d,]*(?:\.\d+)?", text)]


@pytest.mark.parametrize(("kind", "level"), ALL)
def test_every_question_has_four_options_and_a_named_reason_for_each_wrong_one(kind, level):
    for seed in SEEDS:
        q = make(kind, level, seed)
        assert len(set(q["options"])) == 4 and q["steps"]
        assert [m is None for m in q["mistakes"]] == [i == q["answer"] for i in range(4)]
        assert all(m in MISTAKES for m in q["mistakes"] if m)
        assert q == make(kind, level, seed)


@pytest.mark.parametrize(("kind", "level"), ALL)
def test_no_type_runs_dry(kind, level):
    drawn = 60 if kind in ("syllogism", "seating") else 200
    different = len({fingerprint(make(kind, level, s)) for s in range(drawn)})
    assert different >= 50, f"only {different} different ones in {drawn}"


def test_price_changes():
    for _, q in each("successive_change"):
        price, *_ = numbers(q["stem"])
        for way, pct in re.findall(r"(rises|falls) by (\d+)%", q["stem"]):
            price *= F(100 + int(pct) * (1 if way == "rises" else -1), 100)
        assert numbers(right(q)) == [price]


def test_original_price():
    for _, q in each("before_the_change"):
        *pcts, paid = numbers(q["stem"])
        start, = numbers(right(q))
        assert start * (100 - pcts[0]) / 100 * (100 + (pcts[1] if len(pcts) > 1 else 0)) / 100 == paid


def test_shared_money():
    for _, q in each("ratio_share"):
        names, parts = re.split(r", | and ", q["stem"].split(" share ")[0]), [int(x) for x in re.search(r"ratio ([\d:]+\d)", q["stem"])[1].split(":")]
        amounts = dict(zip(names, parts, strict=True))
        who = re.search(r"does (\w+) get", q["stem"])[1]
        if more := re.search(r"(\w+) gets ₹([\d,]+) more than (\w+)", q["stem"]):
            unit = F(int(more[2].replace(",", "")), amounts[more[1]] - amounts[more[3]])
        else:
            unit = F(int(re.search(r"total is ₹([\d,]+)", q["stem"])[1].replace(",", "")), sum(parts))
        assert numbers(right(q)) == [unit * amounts[who]]


def test_average_speed():
    for level, q in each("average_speed"):
        legs = [(F(1), F(s)) for s in re.findall(r"1 hour at (\d+)", q["stem"])] if level == 1 else [(F(int(d), int(s)), F(s)) for d, s in re.findall(r"(\d+) km at (\d+)", q["stem"])]
        assert numbers(right(q)) == [sum(t * s for t, s in legs) / sum(t for t, _ in legs)]


def test_shared_work_finishes_the_job():
    for level, q in each("shared_work"):
        a, b, *alone = numbers(q["stem"])
        alone, days = (alone[0] if alone else 0), numbers(right(q))[0]
        both = days - alone if level >= 4 else days
        assert (alone + both) / a + both / b == 1


def test_growth_and_loss():
    for _, q in each("compound_interest"):
        amount, rate, years = numbers(q["stem"])
        end = amount * (1 + rate * (-1 if "loses" in q["stem"] else 1) / 100) ** int(years)
        assert numbers(right(q)) == [abs(end - amount) if re.search("How much (interest|value)", q["stem"]) else end]


def test_two_picks_by_listing_every_pair():
    for level, q in each("two_picks", range(15)):
        one, other = map(int, numbers(q["stem"])[:2])
        pairs = list(permutations([1] * one + [0] * other, 2))
        wanted = (lambda p: sum(p) == 2) if level <= 2 else (lambda p: sum(p) == 1) if level == 3 else (lambda p: sum(p) >= 1)
        assert F(right(q)) == F(sum(map(wanted, pairs)), len(pairs))


def test_tables_are_read_correctly():
    for level, q in each("table_reading"):
        rows, years = {r[0]: [int(x) for x in r[1:]] for r in q["table"]["rows"]}, q["table"]["head"][1:]
        name = next(n for n in rows if n in q["stem"])
        at = [years.index(y) for y in re.findall(r"20\d\d", q["stem"])]
        old = rows[name][at[0]]
        want = F(rows[name][at[1]] - old, old) if level <= 3 else F(old, sum(r[at[0]] for r in rows.values()))
        assert numbers(right(q))[0] == abs(want) * 100 and right(q).startswith("−") == (want < 0)


def test_averages():
    for level, q in each("missing_average"):
        got, = numbers(right(q))
        if level <= 2:
            n, old, new = numbers(q["stem"])
            assert (n * old + got) / (n + 1) == new
        else:
            n, old, truly, wrongly = numbers(q["stem"])
            assert got * n == old * n + (truly - wrongly) * (2 if "two equal" in q["stem"] else 1)


def test_weekdays():
    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    for _, q in each("weekday"):
        said = re.match(r"(Today|Yesterday|Tomorrow|The day before yesterday) \w+ (\w+)\.", q["stem"])
        today = days.index(said[2]) - {"Today": 0, "Yesterday": -1, "Tomorrow": 1, "The day before yesterday": -2}[said[1]]
        n = int(re.search(r"(\d+) days", q["stem"])[1])
        assert right(q) == days[(today + (-n if "ago" in q["stem"] else n)) % 7]


def test_only_one_row_fits_the_seating_clues():
    ordinals = ["first", "second", "third", "fourth", "fifth", "sixth"]
    for _, q in each("seating", range(12)):
        people = re.split(r", | and ", q["stem"].split(" sit in a row")[0])
        assert len(people) == {1: 4, 2: 4, 3: 5, 4: 5, 5: 6}[q["level"]] and set(q["options"]) <= set(people)
        assert len(q["steps"]) == len(people)  # each other person ruled out, then the row
        tests = []
        for clue in q["stem"].split(". ")[2:-1]:
            w = re.findall(r"\b(?:Anil|Bela|Chen|Dina|Eli|Fay|Gita|Hari)\b", clue)
            if "immediately" in clue:
                tests.append(lambda o, w=w: o.index(w[1]) == o.index(w[0]) + 1)
            elif "somewhere" in clue:
                tests.append(lambda o, w=w: o.index(w[0]) < o.index(w[1]))
            elif "Exactly one" in clue:
                tests.append(lambda o, w=w: abs(o.index(w[0]) - o.index(w[1])) == 2)
            elif "next to" in clue:
                tests.append(lambda o, w=w: abs(o.index(w[0]) - o.index(w[1])) > 1)
            else:
                tests.append(lambda o, w=w, end="sits at one" in clue: (o.index(w[0]) in (0, len(o) - 1)) == end)
        fits = [o for o in permutations(people) if all(t(o) for t in tests)]
        assert len(fits) == 1, q["stem"]
        assert fits[0][ordinals.index(re.search(r"Who sits (\w+)", q["stem"])[1])] == right(q)


def test_exactly_one_conclusion_follows():
    """Checked with sets of people drawn at random: the right one never fails, each wrong one does."""
    import random
    rng = random.Random(1)
    worlds = [[(rng.random() < 0.5, rng.random() < 0.5, rng.random() < 0.5) for _ in range(rng.randrange(1, 5))] for _ in range(6000)]
    worlds = [w for w in worlds if all(any(p[i] for p in w) for i in range(3))]

    def holds(world, text, names):
        m = re.fullmatch(r"(All|No|Some) (\w+) are (not )?(\w+)", text.rstrip("."))
        x, y = names.index(m[2]), names.index(m[4])
        if m[1] == "All":
            return all(p[y] for p in world if p[x])
        hit = any(p[x] and p[y] != bool(m[3]) for p in world)
        return hit if m[1] == "Some" else not hit

    for _, q in each("syllogism", range(12)):
        one, two = q["stem"].split(". ")[:2]
        names = list(dict.fromkeys(w for w in re.findall(r"[a-z]+", one + " " + two) if w not in ("are", "not", "ll", "ome", "o")))
        fits = [w for w in worlds if holds(w, one, names) and holds(w, two, names)]
        assert fits
        assert [all(holds(w, o, names) for w in fits) for o in q["options"]] == [i == q["answer"] for i in range(4)], q["stem"]


def test_letter_codes_use_the_example_rule():
    for _, q in each("letter_code"):
        plain, coded, target = re.findall(r"\b[A-Z]{5}\b", q["stem"])
        fits = set()  # every rule that explains the example, not only the one meant
        for flip in (False, True):
            shifts = [(ord(b) - ord(a)) % 26 for a, b in zip(plain, coded[::-1] if flip else coded, strict=True)]
            steps = {(b - a) % 26 for a, b in zip(shifts, shifts[1:], strict=False)}
            if len(steps) == 1:
                out = "".join(chr((ord(c) - 65 + s) % 26 + 65) for c, s in zip(target, shifts, strict=True))
                fits.add(out[::-1] if flip else out)
        assert fits == {right(q)}


def test_walks_end_where_the_answer_says():
    compass = {"north": 1j, "south": -1j, "east": 1, "west": -1}
    for _, q in each("walk_home"):
        first = re.search(r"goes (\d+) k?m (\w+)", q["stem"])
        face = compass[first[2]]
        at = int(first[1]) * face
        for turn, d in re.findall(r"turns (left|right)(?: again)? and goes (\d+)", q["stem"]):
            face *= 1j if turn == "left" else -1j
            at += int(d) * face
        assert math.isclose(abs(at), float(numbers(right(q))[0]))
        if "-" in right(q):
            assert right(q).endswith(f"{'north' if at.imag > 0 else 'south'}-{'east' if at.real > 0 else 'west'}")


def run_pseudocode(code):
    """The printed program, turned into Python and run."""
    out, body = [], []
    for line in code.split("\n"):
        pad, t = line[:len(line) - len(line.lstrip())], line.strip()
        if m := re.fullmatch(r"for i from (\d+) to (\d+)(?: in steps of (\d+))?", t):
            t = f"for i in range({m[1]}, {m[2]} + 1, {m[3] or 1}):"
        elif t.startswith("if "):
            t = t.replace(" mod ", " % ").replace(" = ", " == ") + ":"
        elif t == "else":
            t = "else:"
        elif t.startswith("function "):
            t = "def f(n):"
        elif m := re.fullmatch(r"swap (.+) and (.+)", t):
            t = f"{m[1]}, {m[2]} = {m[2]}, {m[1]}"
        elif t == "s = empty stack":
            t = "s = []"
        elif t.startswith("push "):
            t = f"s.append({t[5:]})"
        elif t == "pop":
            t = "s.pop()"
        elif t == "print the top of s":
            t = "out.append(s[-1])"
        elif t.startswith("print "):
            t = f"out.append({t[6:]})"
        body.append(pad + t)
    scope = {"out": out}
    exec("\n".join(body), scope)  # noqa: S102  (our own generated programs)
    return out, scope


@pytest.mark.parametrize("kind", ["loop_trace", "list_trace", "recursion_trace"])
def test_programs_do_what_the_answer_says(kind):
    for _, q in each(kind):
        out, scope = run_pseudocode(q["code"])
        got = scope["f"](int(re.search(r"f\((\d+)\)", q["stem"])[1])) if kind == "recursion_trace" else out[0]
        assert str(got) == right(q), q["code"]


def test_families_say_whether_the_answer_is_a_man_or_a_woman():
    male, female = {"son", "brother", "father"}, {"daughter", "sister", "mother"}
    for _, q in each("family"):
        who = re.search(r"How is (\w+) related", q["stem"])[1]
        words = set(re.findall(rf"\b{who} is the (\w+) of", q["stem"]))
        answer = right(q).lower()
        assert answer == "cousin" or (words and (words <= male or words <= female))
        assert answer == "cousin" or (words <= male) == (answer in ("grandson", "uncle", "nephew", "grandfather"))


def asked(question, choice, sure=True, seconds=30):
    return {**question, "choice": choice, "sure": sure, "seconds": seconds}


def test_the_level_follows_the_answers_and_nothing_seen_comes_back():
    history, seen = [], set()
    for n in range(12):
        q = next_question(history, ["numerical"], seen, seed=9)
        assert fingerprint(q) not in seen
        seen.add(fingerprint(q))
        history.append(asked(q, q["answer"] if n < 8 else (q["answer"] + 1) % 4))
    assert [a["level"] for a in history[:7]] == [2, 3, 3, 4, 4, 5, 5]
    assert ability(history, "numerical") == 1.0
    assert len({a["kind"] for a in history[:9]}) == 9  # every type once before any comes twice


def test_the_summary_names_the_mistake_and_splits_sure_from_unsure():
    q = make("average_speed", 2, 1)
    slip = q["mistakes"].index("averages_rates")
    got = summary([asked(q, q["answer"]), asked(q, slip), asked(q, slip, sure=False), asked(q, None, sure=False)])
    assert (got["right"], got["of"], got["skipped"]) == (1, 4, 1)
    assert got["mistakes"] == [{"id": "averages_rates", "text": MISTAKES["averages_rates"], "times": 2}]
    assert got["sure"] == {"right": 1, "of": 2} and got["unsure"] == {"right": 0, "of": 1}


def test_family_answers_follow_from_the_facts():
    """Builds the tree from the sentences alone and walks it."""
    for _, q in each("family"):
        facts = re.findall(r"(\w+) is the (\w+) of (\w+)\.", q["stem"])
        parent = {(a, b) for a, w, b in facts if w in ("father", "mother")} | {(b, a) for a, w, b in facts if w in ("son", "daughter")}
        siblings = {frozenset((a, b)) for a, w, b in facts if w in ("brother", "sister")}
        for pair in siblings:  # they share their parents
            a, b = pair
            parent |= {(p, b) for p, c in parent if c == a} | {(p, a) for p, c in parent if c == b}

        def parents(x, parent=parent):
            return {p for p, c in parent if c == x}

        def sibling(x, y, siblings=siblings):
            return frozenset((x, y)) in siblings

        a, b = re.search(r"How is (\w+) related to (\w+)\?", q["stem"]).groups()
        fits = {
            "grandson granddaughter": any(b in parents(p) for p in parents(a)), "grandfather grandmother": any(a in parents(p) for p in parents(b)),
            "uncle aunt": any(sibling(a, p) for p in parents(b)), "nephew niece": any(sibling(b, p) for p in parents(a)),
            "cousin": any(sibling(p, r) for p in parents(a) for r in parents(b)),
            "father mother": a in parents(b), "son daughter": b in parents(a), "brother sister": sibling(a, b),
        }
        true = [words for words, holds in fits.items() if holds]
        assert len(true) == 1 and right(q).lower() in true[0].split(), q["stem"]


def test_series_answers_follow_from_the_numbers_shown():
    def answers(xs):
        gaps = [b - a for a, b in zip(xs, xs[1:], strict=False)]
        if len(set(gaps)) == 1:
            yield xs[-1] + gaps[0]
        seconds = {b - a for a, b in zip(gaps, gaps[1:], strict=False)}
        if len(seconds) == 1:
            yield xs[-1] + gaps[-1] + seconds.pop()
        for m in (2, 3):
            if len({b - m * a for a, b in zip(xs, xs[1:], strict=False)}) == 1:
                yield xs[-1] * m + xs[1] - m * xs[0]
        if len({c - a - b for a, b, c in zip(xs, xs[1:], xs[2:], strict=False)}) == 1:
            yield xs[-1] + xs[-2] + xs[2] - xs[0] - xs[1]
        if len(xs) >= 7 and all(len({b - a for a, b in zip(h, h[1:], strict=False)}) == 1 for h in (xs[::2], xs[1::2])):
            yield 2 * xs[-2] - xs[-4]

    for _, q in each("number_series"):
        shown = [int(n) for n in re.findall(r"\d+", q["stem"])]
        assert set(answers(shown)) == {int(right(q))}, q["stem"]
