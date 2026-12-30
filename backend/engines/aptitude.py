# backend/engines/aptitude.py
# Aptitude questions made by code. The same code works out the answer, so no
# model can get a key wrong, and every wrong option is what a named mistake
# would give: choosing it says which mistake was made.
#
# A question is rebuilt exactly from (kind, level, seed). Levels run 1 to 5 and
# change the structure (more steps, more clues), not only the size of numbers.
# Research and limits: docs/upgrade/APTITUDE_RESEARCH.md

from __future__ import annotations

import random
from fractions import Fraction as F
from itertools import combinations, pairwise, permutations, product
from math import gcd

LEVELS = range(1, 6)
OPTIONS = 4
TRIES = 400

MISTAKES = {
    "adds_percentages": "Adding percentages that apply to different amounts",
    "wrong_base": "Taking the percentage of the wrong amount",
    "wrong_direction": "Going the right distance in the wrong direction",
    "stops_early": "Stopping one step before the end",
    "one_step_too_many": "Going one step too far",
    "wrong_share": "Working out the other share",
    "part_as_whole": "Using one part of a ratio as if it were the whole",
    "averages_rates": "Averaging speeds or times that can't be averaged",
    "adds_times": "Adding times when the work is shared",
    "simple_interest": "Leaving out interest on the interest",
    "forgets_removed": "Forgetting that the first pick changes what is left",
    "one_event": "Counting only one of the two events",
    "wrong_row": "Reading the wrong value",
    "wrong_person": "Mixing up who is who",
    "last_gap_only": "Repeating the last gap instead of finding the rule",
    "converse": "Reading a rule backwards",
    "possible_not_certain": "Choosing what may be true, not what must be true",
    "breaks_a_clue": "Choosing an arrangement that breaks a clue",
    "fixed_shift": "Missing that the shift changes from letter to letter",
    "adds_legs": "Adding the distances walked instead of the straight line",
    "loop_bounds": "Running a loop once too often or once too few",
    "order_of_lines": "Using a value before or after it was changed",
    "wrong_branch": "Taking the wrong side of a condition",
}


class _Again(Exception):
    """These numbers don't make a clean question; draw others."""


def _num(x) -> str:
    """12, 12.5 or 12.25; anything longer isn't clean enough to ask."""
    x = F(x)
    for places in (0, 1, 2):
        if (x * 10**places).denominator == 1:
            return f"{float(x):,.{places}f}"
    raise _Again


def _need(ok) -> None:
    if not ok:
        raise _Again


def _money(x) -> str:
    text = _num(x)
    return f"₹{text}0" if text[-2:-1] == "." else f"₹{text}"  # ₹12.50, not ₹12.5


def _choices(rng: random.Random, right: str, wrong: list[tuple[str, str]]) -> dict:
    """Four different options. Two mistakes that lead to one value can't be told apart, so only the first is kept."""
    kept: dict[str, str] = {}
    for text, mistake in wrong:
        if text != right and text not in kept:
            kept[text] = mistake
    _need(len(kept) >= OPTIONS - 1)
    picked = list(kept.items())[:OPTIONS - 1]
    options = [(right, None), *picked]
    rng.shuffle(options)
    return {"options": [t for t, _ in options], "answer": options.index((right, None)), "mistakes": [m for _, m in options]}


# --- numerical ---------------------------------------------------------------

def successive_change(rng, level):
    price = rng.choice([200, 400, 500, 800, 1000, 1200, 2000])
    changes = [rng.choice([10, 20, 25, 30, 40, 50]) * rng.choice([1, -1]) for _ in range(1 + min(level, 3))]
    if level >= 2:
        _need(len({c > 0 for c in changes}) == 2)
    value, steps = F(price), []
    for c in changes:
        new = value * (100 + c) / 100
        steps.append(f"{'Up' if c > 0 else 'Down'} {abs(c)}% from {_money(value)} gives {_money(new)}.")
        before, value = value, new
    words = ", then ".join(f"{'rises' if c > 0 else 'falls'} by {abs(c)}%" for c in changes)
    wrong = [
        (_money(price * F(100 + sum(changes), 100)), "adds_percentages"),
        (_money(before), "stops_early"),
        (_money(before + price * F(changes[-1], 100)), "wrong_base"),
        (_money(before * (100 - changes[-1]) / 100), "wrong_direction"),
    ]
    _need(value > 0 and 100 + sum(changes) > 0)
    return {"stem": f"A price of {_money(price)} {words}. What is the price now?", "steps": steps, **_choices(rng, _money(value), wrong)}


def before_the_change(rng, level):
    original = rng.randrange(4, 60) * (100 if level < 4 else 50)
    cut = rng.choice([10, 20, 25, 40] if level < 3 else [15, 35, 30, 45, 12])
    tax = 0 if level < 3 else rng.choice([5, 10, 20])
    sale = F(original) * (100 - cut) / 100
    paid = sale * (100 + tax) / 100
    steps = ([f"Remove the tax first: {_money(paid)} ÷ {_num(F(100 + tax, 100))} = {_money(sale)}."] if tax else [])
    steps.append(f"{_money(sale)} is {100 - cut}% of the original, so the original is {_money(sale)} ÷ {_num(F(100 - cut, 100))} = {_money(original)}.")
    stem = f"After a {cut}% discount{f' and then {tax}% tax' if tax else ''}, a customer pays {_money(paid)}. What was the original price?"
    wrong = [
        (_money(paid * (100 + cut) / 100), "wrong_base"),
        (_money(paid * F(100 + cut - tax, 100)), "adds_percentages"),
        (_money(paid * 100 / (100 - cut)), "stops_early"),
        (_money(paid * (100 - cut) / 100), "wrong_direction"),
        (_money(paid + original * F(cut, 200)), "wrong_base"),
    ]
    return {"stem": stem, "steps": steps, **_choices(rng, _money(original), wrong)}


def ratio_share(rng, level):
    n = 2 if level < 3 else 3
    names = rng.sample(["Asha", "Ben", "Chitra", "Dev", "Esha", "Farid"], n)
    parts = rng.sample(range(2, 10), n)
    _need(gcd(*parts) == 1)
    unit = rng.randrange(3, 40) * 10
    total, who = sum(parts) * unit, rng.randrange(n)
    other = (who + 1) % n
    ratio = ":".join(map(str, parts))
    if level in (2, 4, 5):  # the total has to be found from a difference
        gap = abs(parts[who] - parts[other]) * unit
        more, less = (who, other) if parts[who] > parts[other] else (other, who)
        given = f"{names[more]} gets {_money(gap)} more than {names[less]}"
        first = f"The difference is {abs(parts[who] - parts[other])} parts = {_money(gap)}, so one part is {_money(unit)}."
        shortcut = F(gap * parts[who], sum(parts))
    else:
        given = f"The total is {_money(total)}"
        first = f"There are {sum(parts)} parts, so one part is {_money(total)} ÷ {sum(parts)} = {_money(unit)}."
        shortcut = F(total, parts[who])
    wrong = [(_money(parts[other] * unit), "wrong_share"), (_money(unit), "stops_early")]
    try:
        wrong.insert(1, (_money(shortcut), "part_as_whole"))
    except _Again:
        pass
    wrong += [(_money((parts[who] + 1) * unit), "one_step_too_many"), (_money(total), "part_as_whole")]
    return {"stem": f"{', '.join(names[:-1])} and {names[-1]} share some money in the ratio {ratio}. {given}. How much does {names[who]} get?",
            "steps": [first, f"{names[who]} has {parts[who]} parts: {parts[who]} × {_money(unit)} = {_money(parts[who] * unit)}."],
            **_choices(rng, _money(parts[who] * unit), wrong)}


def average_speed(rng, level):
    legs = 2 if level < 4 else 3
    speeds = rng.sample([20, 24, 25, 30, 32, 36, 40, 45, 48, 50, 54, 60, 64, 70, 72, 75, 80, 84, 90, 96, 100, 120] if legs == 2 else [20, 24, 30, 36, 40, 45, 48, 60, 72, 80, 90, 120], legs)
    if level == 1:  # equal times: here the plain average is right
        mean = F(sum(speeds), 2)
        slow = 2 * F(speeds[0] * speeds[1], sum(speeds))
        return {"stem": f"A car drives for 1 hour at {speeds[0]} km/h and then 1 hour at {speeds[1]} km/h. What is its average speed for the trip?",
                "steps": [f"It covers {speeds[0]} + {speeds[1]} = {sum(speeds)} km in 2 hours.", f"{sum(speeds)} ÷ 2 = {_num(mean)} km/h. Equal times, so the plain average works."],
                **_choices(rng, f"{_num(mean)} km/h", [(f"{_num(slow)} km/h", "averages_rates"), (f"{sum(speeds)} km/h", "stops_early"),
                                                      (f"{max(speeds)} km/h", "one_event"), (f"{min(speeds)} km/h", "one_event")])}
    lengths = [1] * legs if level != 3 else [1, 2]
    base = rng.choice([60, 72, 90, 120, 144, 150, 180, 240, 300, 360] if legs == 2 else [120, 180, 240, 360, 720])
    distance = [base * k for k in lengths]
    times = [F(d, s) for d, s in zip(distance, speeds, strict=True)]
    right = F(sum(distance)) / sum(times)
    trip = ", then ".join(f"{d} km at {s} km/h" for d, s in zip(distance, speeds, strict=True))
    wrong = [(f"{_num(F(sum(speeds), legs))} km/h", "averages_rates"), (f"{_num(F(distance[0], 1) / times[0])} km/h", "one_event"),
             (f"{_num(F(sum(distance)) / sum(times) / legs)} km/h", "one_step_too_many"), (f"{speeds[-1]} km/h", "one_event")]
    return {"stem": f"A van drives {trip}. What is its average speed for the whole trip?",
            "steps": [f"Total distance: {sum(distance)} km.", f"Total time: {' + '.join(_num(t) for t in times)} = {_num(sum(times))} hours.",
                      f"{sum(distance)} ÷ {_num(sum(times))} = {_num(right)} km/h."],
            **_choices(rng, f"{_num(right)} km/h", wrong)}


def shared_work(rng, level):
    names = rng.sample(["Ravi", "Meera", "Tom", "Zoya"], 2)
    a, b = rng.sample([3, 4, 5, 6, 8, 10, 12, 15, 18, 20, 24, 30, 36, 40, 60], 2)
    alone = 0 if level < 3 else rng.randrange(1, max(2, min(a, 8)))
    left = 1 - F(alone, a)
    together = left / (F(1, a) + F(1, b))
    right = alone + together if level >= 4 else together
    full = 1 / (F(1, a) + F(1, b))
    head = f"{names[0]} can finish a job alone in {a} days and {names[1]} in {b} days."
    steps = [f"In one day {names[0]} does 1/{a} of the job and {names[1]} does 1/{b}; together {F(1, a) + F(1, b)}."]
    if alone:
        steps.insert(0, f"Alone for {alone} {'day' if alone == 1 else 'days'}, {names[0]} does {F(alone, a)} of the job, leaving {left}.")
        stem = f"{head} {names[0]} works alone for {alone} {'day' if alone == 1 else 'days'}, then {names[1]} joins. "
        stem += "How many days does the whole job take?" if level >= 4 else "How many more days do they need?"
    else:
        stem = f"{head} How many days do they need together?"
    steps.append(f"{left if alone else 1} ÷ {F(1, a) + F(1, b)} = {_num(together)} days.")
    if level >= 4:
        steps.append(f"Add the {alone} worked alone: {_num(right)} days.")
    wrong = [(together, "stops_early"), (full, "stops_early"), (F(a + b, 2), "averages_rates"), (a + b, "adds_times"), (F(a + b, 4), "averages_rates"), (abs(a - b), "wrong_direction")]
    clean = []
    for value, mistake in wrong:
        try:
            clean.append((f"{_num(value)} days", mistake))
        except _Again:
            continue
    return {"stem": stem, "steps": steps, **_choices(rng, f"{_num(right)} days", clean)}


def _losing_value(rng, level, amount, rate):
    thing = rng.choice(["A laptop", "A delivery van", "A printer", "A camera", "A machine"])
    years, value, steps = 2 if level < 4 else 3, F(amount), []
    for y in range(1, years + 1):
        before, value = value, value * (100 - rate) / 100
        steps.append(f"After year {y}: {_money(before)} × {_num(F(100 - rate, 100))} = {_money(value)}.")
    lost = level in (2, 3, 5)
    if lost:
        steps.append(f"Lost: {_money(amount)} − {_money(value)} = {_money(amount - value)}.")

    def shown(v):
        return _money(amount - v if lost else v)
    flat = amount * F(100 - rate * years, 100)
    _need(flat > 0)
    wrong = [(shown(flat), "adds_percentages"), (shown(before), "stops_early"), (shown(value * (100 - rate) / 100), "one_step_too_many"),
             (_money(value if lost else amount - value), "wrong_share")]
    return {"stem": f"{thing} costs {_money(amount)} and loses {rate}% of its current value every year. {'How much value has it lost' if lost else 'What is it worth'} after {years} years?",
            "steps": steps, **_choices(rng, shown(value), wrong)}


def compound_interest(rng, level):
    growing = rng.random() < 0.6
    amount, rate = rng.randrange(2, 81) * 500, rng.choice([4, 5, 8, 10, 12, 15, 20, 25])
    if not growing:
        return _losing_value(rng, level, amount, rate)
    years = 2 if level < 4 else 3
    value, steps = F(amount), []
    for y in range(1, years + 1):
        before, value = value, value * (100 + rate) / 100
        steps.append(f"After year {y}: {_money(before)} × {_num(F(100 + rate, 100))} = {_money(value)}.")
    interest_only = level in (2, 3, 5)
    simple = amount * F(100 + rate * years, 100)
    off = amount if interest_only else 0
    if interest_only:
        steps.append(f"Interest: {_money(value)} − {_money(amount)} = {_money(value - amount)}.")
    wrong = [(_money(simple - off), "simple_interest"), (_money(before - off), "stops_early"),
             (_money(value * (100 + rate) / 100 - off), "one_step_too_many"), (_money(value if interest_only else value - amount), "stops_early")]
    ask = "How much interest does it earn" if interest_only else "What is it worth"
    story = rng.choice([f"{_money(amount)} is invested at {rate}% a year, with interest added to the balance each year.",
                        f"A savings account holds {_money(amount)} and pays {rate}% a year on the whole balance.",
                        f"A bond of {_money(amount)} grows by {rate}% of its current value every year."])
    return {"stem": f"{story} {ask} after {years} years?",
            "steps": steps, **_choices(rng, _money(value - off), wrong)}


def two_picks(rng, level):
    red, blue = rng.randrange(2, 13), rng.randrange(2, 13)
    holder, one, other, act = rng.choice([
        ("A bag holds {} red and {} blue balls.", "red", "blue", "Two are taken out without putting any back."),
        ("A team has {} testers and {} designers.", "testers", "designers", "Two people are picked at random for a call."),
        ("A box has {} working and {} broken chargers.", "working", "broken", "Two are picked at random."),
        ("A shelf has {} novels and {} atlases.", "novels", "atlases", "Two are picked at random."),
        ("A queue holds {} urgent and {} routine tickets.", "urgent", "routine", "Two are picked at random.")])
    single = one.removesuffix("s") if one.endswith("s") else one
    article = "a " if one.endswith("s") else ""
    n = red + blue
    both = F(red, n) * F(red - 1, n - 1)
    if level <= 2:
        right, ask = both, f"both are {one}"
        steps = [f"First pick: {red}/{n}. Then {red - 1} of the {one} are left out of {n - 1}.", f"{red}/{n} × {red - 1}/{n - 1} = {both}."]
        wrong = [(F(red, n) ** 2, "forgets_removed"), (F(red, n), "one_event"), (1 - both, "wrong_share"), (F(red - 1, n - 1), "one_event")]
    elif level <= 3:
        right, ask = 2 * F(red, n) * F(blue, n - 1), f"one is {article}{single} and the other isn't"
        steps = [f"First {one}, then {other}: {red}/{n} × {blue}/{n - 1}. The other order has the same chance.", f"Twice that is {right}."]
        wrong = [(right / 2, "one_event"), (2 * F(red, n) * F(blue, n), "forgets_removed"), (1 - right, "wrong_share"), (F(red * blue, n * n), "forgets_removed")]
    else:
        none = F(blue, n) * F(blue - 1, n - 1)
        right, ask = 1 - none, f"at least one is {article}{single}"
        steps = [f"Easier the other way round: neither is, with chance {blue}/{n} × {blue - 1}/{n - 1} = {none}.", f"1 − {none} = {right}."]
        wrong = [(1 - F(blue, n) ** 2, "forgets_removed"), (none, "wrong_share"), (both, "wrong_share"), (F(red, n), "one_event")]
    _need(0 < right < 1 and all(0 < w < 1 for w, _ in wrong))
    return {"stem": f"{holder.format(red, blue)} {act} What is the chance that {ask}?",
            "steps": steps, **_choices(rng, str(right), [(str(w), m) for w, m in wrong])}


def table_reading(rng, level):
    rows = rng.sample(["North", "South", "East", "West"], 3)
    data = [[rng.randrange(4, 40) * 10 for _ in range(3)] for _ in rows]
    years = ["2023", "2024", "2025"]
    r, c = rng.randrange(3), rng.randrange(2)
    old, new, other = data[r][c], data[r][c + 1], data[(r + 1) % 3]
    table = {"head": ["Orders", *years], "rows": [[name, *map(str, row)] for name, row in zip(rows, data, strict=True)]}
    if level <= 3:
        _need(old != new and other[c] != other[c + 1])
        change = F(new - old, old) * 100
        _need(change.denominator == 1)
        up = "+" if change > 0 else "−"
        def pct(x, sign=up):
            return f"{sign}{abs(round(x))}%"
        return {"stem": f"By what percentage did orders in {rows[r]} change from {years[c]} to {years[c + 1]}?", "table": table,
                "steps": [f"The change is {new} − {old} = {new - old}.".replace("= -", "= −"), f"Compare with where it started: {abs(new - old)} ÷ {old} = {abs(change)}%, {'up' if change > 0 else 'down'}."],
                **_choices(rng, pct(change), [(pct(F(new - old, new) * 100), "wrong_base"), (pct(change, "−" if up == "+" else "+"), "wrong_direction"),
                                              (pct(F(other[c + 1] - other[c], other[c]) * 100, "+" if other[c + 1] > other[c] else "−"), "wrong_row"),
                                              (pct(new - old), "stops_early")])}
    total, total_other = sum(row[c] for row in data), sum(row[c + 1] for row in data)
    share = F(old, total) * 100
    _need(share.denominator == 1)
    return {"stem": f"What share of all {years[c]} orders came from {rows[r]}?", "table": table,
            "steps": [f"All {years[c]} orders: {' + '.join(str(row[c]) for row in data)} = {total}.", f"{old} ÷ {total} = {share}%."],
            **_choices(rng, f"{share}%", [(f"{round(F(old, sum(data[r])) * 100)}%", "wrong_row"), (f"{round(F(old, total - old) * 100)}%", "wrong_base"),
                                         (f"{round(F(new, total_other) * 100)}%", "wrong_row"), (f"{round(F(other[c], total) * 100)}%", "wrong_row")])}


def missing_average(rng, level):
    n = rng.randrange(4, 8)
    what, unit = rng.choice([("test scores", "marks"), ("monthly bills", "rupees"), ("response times", "ms"), ("order values", "rupees")])
    old, k = rng.randrange(30, 90), 1 if level <= 3 else 2
    if level <= 2:
        new = old + rng.choice([-1, 1]) * rng.randrange(1, 7)
        value = new * (n + 1) - old * n
        _need(value > 0)
        return {"stem": f"The average of {n} {what} is {old} {unit}. After one more is added, the average is {new}. What was the new one?",
                "steps": [f"Before: {n} × {old} = {n * old}.", f"After: {n + 1} × {new} = {(n + 1) * new}.", f"The difference is {value}."],
                **_choices(rng, str(value), [(str(new), "stops_early"), (str(2 * new - old), "averages_rates"), (str(new * n - old * (n - 1)), "loop_bounds"), (str(abs(new - old) * (n + 1)), "wrong_base")])}
    wrongly, truly = rng.sample(range(10, 100), 2)
    count = n * (5 if level == 5 else 2)
    fixed = old + F(k * (truly - wrongly), count)
    return {"stem": f"The average of {count} {what} was worked out as {old} {unit}. Then {'one value' if k == 1 else 'two equal values'} of {truly} {'was' if k == 1 else 'were'} found to have been entered as {wrongly}. What is the correct average?",
            "steps": [f"The total is off by {k} × ({truly} − {wrongly}) = {k * (truly - wrongly)}.".replace("= -", "= −"), f"Shared over {count} values that is {_num(abs(fixed - old))}, {'up' if fixed > old else 'down'}.", f"The correct average is {_num(fixed)}."],
            **_choices(rng, _num(fixed), [(_num(old - F(k * (truly - wrongly), count)), "wrong_direction"), (_num(old + k * (truly - wrongly)), "stops_early"),
                                          (_num(old + F(2 * k * (truly - wrongly), count)), "adds_times"), (_num(old + F((truly - wrongly), count * (2 if k == 1 else 1))), "one_event")])}


# --- logical -----------------------------------------------------------------

def number_series(rng, level):
    a, d, m = rng.randrange(2, 15), rng.randrange(2, 9), rng.choice([2, 3])
    if level == 1:
        s, rule = [a + d * i for i in range(6)], f"Add {d} each time."
    elif level == 2:
        s, rule = [a], f"The gap starts at {d} and grows by {m} each time."
        for i in range(5):
            s.append(s[-1] + d + m * i)
    elif level == 3:
        s, rule = [a], f"Multiply by {m} and add {d}."
        for _ in range(5):
            s.append(s[-1] * m + d)
    elif level == 4:
        b, e = a + rng.randrange(5, 30), rng.randrange(2, 9)
        _need(e != d)
        s = [(a + d * (i // 2)) if i % 2 == 0 else (b - e * (i // 2)) for i in range(8)]
        rule = f"Two series take turns: one adds {d}, the other takes away {e}."
        _need(min(s) > 0)
    else:
        s, rule = [a, a + d], f"Each number is the two before it added together, plus {m}."
        for _ in range(5):
            s.append(s[-1] + s[-2] + m)
    right, shown = s[-1], s[:-1]
    gap = shown[-1] - shown[-2]
    wrong = [(shown[-1] + gap, "last_gap_only"), (shown[-1] - (right - shown[-1]), "wrong_direction"), (right + (d if level != 1 else 1), "one_step_too_many"),
             (right - (d if level != 1 else 1), "stops_early"), (right + m, "one_step_too_many"), (right - m, "stops_early")]
    return {"stem": "What comes next? " + ", ".join(map(str, shown)) + ", …", "steps": [rule, f"So the next number is {right}."],
            **_choices(rng, str(right), [(str(w), k) for w, k in wrong if w > 0])}


# Each kind of thing in the world is a yes/no for A, B and C; a "world" says
# which of the eight kinds exist. A conclusion follows if it holds in every
# world where the statements do. Every group has someone in it, as in ordinary speech.
_KINDS = list(product((0, 1), repeat=3))
_WORLDS = [[k for k, on in zip(_KINDS, bits, strict=True) if on] for bits in product((0, 1), repeat=8)]
_WORLDS = [w for w in _WORLDS if all(any(k[i] for k in w) for i in range(3))]


def _holds(world, statement) -> bool:
    quantity, x, y = statement
    if quantity == "all":
        return all(k[y] for k in world if k[x])
    if quantity == "no":
        return not any(k[x] and k[y] for k in world)
    if quantity == "some":
        return any(k[x] and k[y] for k in world)
    return any(k[x] and not k[y] for k in world)  # "some_not"


def follows(statements, conclusion) -> bool:
    return all(_holds(w, conclusion) for w in _WORLDS if all(_holds(w, s) for s in statements))


def syllogism(rng, level):
    names = rng.sample(["painters", "runners", "teachers", "singers", "drivers", "cooks", "writers", "swimmers"], 3)
    kinds = ["all"] if level == 1 else ["all", "no"] if level <= 3 else ["all", "no", "some", "some_not"]
    first, second = (rng.choice(kinds), 0, 1), (rng.choice(kinds), *rng.choice([(1, 2), (2, 1)] if level > 1 else [(1, 2)]))
    statements = [first, second]
    _need(level < 3 or {first[0], second[0]} != {"all"})
    _need(level < 4 or {first[0], second[0]} & {"some", "some_not"})
    _need(any(all(_holds(w, s) for s in statements) for w in _WORLDS))

    def say(s):
        quantity, x, y = s
        return {"all": f"All {names[x]} are {names[y]}", "no": f"No {names[x]} are {names[y]}", "some": f"Some {names[x]} are {names[y]}",
                "some_not": f"Some {names[x]} are not {names[y]}"}[quantity] + "."

    said = {first, second}
    everything = [(q, x, y) for q in ("all", "no", "some", "some_not") for x, y in permutations(range(3), 2)]
    true = [c for c in everything if follows(statements, c) and c not in said and {c[1], c[2]} == {0, 2}]
    _need(true)
    right = rng.choice(true)
    backwards = [(c, "converse") for c in ((q, y, x) for q, x, y in (first, second, right)) if not follows(statements, c)]
    maybe = [(c, "possible_not_certain") for c in everything if {c[1], c[2]} == {0, 2} and not follows(statements, c)]
    rng.shuffle(maybe)
    wrong = [(say(c), m) for c, m in backwards + maybe]
    link = names[1]

    def can_fail(c):
        quantity, x, y = c
        return f"\u201c{say(c)}\u201d can fail: " + {
            "all": f"nothing rules out one of the {names[x]} not being among the {names[y]}.", "no": f"nothing rules out one person being in both groups, {names[x]} and {names[y]}.",
            "some": f"the {names[x]} and the {names[y]} could have nobody in common.", "some_not": f"all the {names[x]} could be {names[y]}."}[quantity]

    built = _choices(rng, say(right), wrong)
    offered = {say(c): c for c, _ in backwards + maybe}
    return {"stem": f"{say(first)} {say(second)} There is at least one person in each group. Which of these must be true?",
            "steps": [f"Both statements are about {link}, so {link} is what links the other two groups.",
                      f"Whatever else is true, this has to hold: {say(right)}", *(can_fail(offered[o]) for o in built["options"] if o != say(right))],
            **built}


def seating(rng, level):
    n = 4 if level <= 2 else 5 if level <= 4 else 6
    people = rng.sample(["Anil", "Bela", "Chen", "Dina", "Eli", "Fay", "Gita", "Hari"], n)
    order = tuple(rng.sample(people, n))
    at = {p: i for i, p in enumerate(order)}

    def clues():
        for a, b in permutations(people, 2):
            gap = at[b] - at[a]
            if gap == 1:
                yield f"{a} sits immediately to the left of {b}.", lambda o, a=a, b=b: o.index(b) - o.index(a) == 1
            if gap > 0:
                yield f"{a} sits somewhere to the left of {b}.", lambda o, a=a, b=b: o.index(b) > o.index(a)
            if gap == 2:
                yield f"Exactly one person sits between {a} and {b}.", lambda o, a=a, b=b: abs(o.index(b) - o.index(a)) == 2
            if abs(gap) != 1 and a < b:
                yield f"{a} and {b} don't sit next to each other.", lambda o, a=a, b=b: abs(o.index(b) - o.index(a)) != 1
        for a in people:
            if at[a] in (0, n - 1):
                yield f"{a} sits at one end.", lambda o, a=a: o.index(a) in (0, n - 1)
            else:
                yield f"{a} doesn't sit at an end.", lambda o, a=a: o.index(a) not in (0, n - 1)

    pool = list(clues())
    rng.shuffle(pool)
    left, used = list(permutations(people)), []
    for text, test in pool:  # keep a clue only if it rules something out
        fits = [o for o in left if test(o)]
        if len(fits) < len(left):
            left, used = fits, [*used, (text, test)]
        if len(left) == 1:
            break
    _need(left == [order])
    everyone = list(permutations(people))
    for clue in list(used):  # and drop any the others already cover
        rest = [c for c in used if c is not clue]
        if sum(all(t(o) for _, t in rest) for o in everyone) == 1:
            used = rest
    _need(len(used) >= 2 + (level >= 3))
    seat = rng.randrange(n)
    ordinal = ["first", "second", "third", "fourth", "fifth", "sixth"][seat]
    right, mirror = order[seat], order[n - 1 - seat]
    others = [p for p in people if p not in (right, mirror)]
    rng.shuffle(others)
    wrong = ([(mirror, "wrong_direction")] if mirror != right else []) + [(p, "breaks_a_clue") for p in others]

    def why_not(person):
        """The fewest clues that together keep this person out of the seat."""
        there = [o for o in everyone if o[seat] == person]
        for size in range(1, len(used) + 1):
            for some in combinations(used, size):
                if not any(all(t(o) for _, t in some) for o in there):
                    return f"{person} can't be {ordinal}: " + " ".join(t for t, _ in some)
        raise _Again

    named = sorted(people)
    return {"stem": f"{', '.join(named[:-1])} and {named[-1]} sit in a row, all facing you. Left and right are as you see them. " + " ".join(t for t, _ in used) + f" Who sits {ordinal} from the left?",
            "steps": [*(why_not(p) for p in people if p != right), f"That leaves {right}. The whole row is {', '.join(order)}."],
            **_choices(rng, right, wrong)}


def _readings(example, coded, target) -> set[str]:
    """Every answer a careful reader could reach: shifts that change evenly, read forwards or backwards."""
    found = set()
    for flip in (False, True):
        shifts = [(ord(b) - ord(a)) % 26 for a, b in zip(example, coded[::-1] if flip else coded, strict=True)]
        if len({(b - a) % 26 for a, b in pairwise(shifts)}) == 1:
            out = "".join(chr((ord(c) - 65 + s) % 26 + 65) for c, s in zip(target, shifts, strict=True))
            found.add(out[::-1] if flip else out)
    return found


def letter_code(rng, level):
    words = ["TRAIN", "PLANT", "CLOUD", "STONE", "BRICK", "MOUSE", "FIELD", "NIGHT", "WATER", "HOUSE"]
    example, target = rng.sample(words, 2)
    k = rng.randrange(1, 5)
    step = 0 if level <= 1 else 1 if level <= 3 else -1
    flip = level in (3, 5)

    def code(word, k=k, step=step, flip=flip):
        out = "".join(chr((ord(c) - 65 + k + step * i) % 26 + 65) for i, c in enumerate(word))
        return out[::-1] if flip else out

    _need(_readings(example, code(example), target) == {code(target)})
    rule = f"Move the first letter {k} forward" + ("" if not step else f", and each next letter one {'more' if step > 0 else 'less'} than the one before") + ("; move every other letter the same" if not step else "")
    wrong = [(code(target, step=0), "fixed_shift"), (code(target, k=-k, step=-step), "wrong_direction"), (code(target, flip=not flip), "wrong_direction"),
             (code(target, k=k + 1), "one_step_too_many"), (code(target, k=k - 1), "stops_early")]
    return {"stem": f"In a code, {example} is written as {code(example)}. How is {target} written?",
            "steps": [rule + "." + (" Then write the result backwards." if flip else ""), f"{target} becomes {code(target)}."], **_choices(rng, code(target), wrong)}


def walk_home(rng, level):
    a, b, c = rng.choice([(3, 4, 5), (6, 8, 10), (5, 12, 13), (8, 15, 17), (7, 24, 25), (20, 21, 29)])
    size = rng.randrange(1, 5)
    a, b, c = a * size, b * size, c * size
    if rng.random() < 0.5:
        a, b = b, a
    name, unit = rng.choice([("Maya", "km"), ("Omar", "km"), ("A robot", "m"), ("A drone", "m"), ("Priya", "km")])
    extra = 0 if level <= 2 else rng.randrange(1, 7)
    turn = rng.choice(["left", "right"])
    start = rng.randrange(4)
    compass = ["north", "east", "south", "west"]
    side = 1 if turn == "right" else -1
    second = compass[(start + side) % 4]
    path = f"goes {a + extra} {unit} {compass[start]}, turns {turn} and goes {b} {unit}"
    steps = [f"The {turn} turn points {second}."]
    if extra:
        path += f", then turns {turn} again and goes {extra} {unit}"
        steps.append(f"The last {extra} {unit} goes back {compass[(start + 2) % 4]}, leaving {a} {unit} {compass[start]}.")
    walked = a + b + 2 * extra
    if level >= 4:
        def corner(p, q):
            return "-".join(sorted((p, q), key=lambda x: x in ("east", "west")))
        right = f"{c} {unit} {corner(compass[start], second)}"
        away = compass[(start - side) % 4]
        wrong = [(f"{c} {unit} {corner(compass[start], away)}", "wrong_direction"), (f"{a + b} {unit} {corner(compass[start], second)}", "adds_legs"),
                 (f"{c} {unit} {corner(compass[(start + 2) % 4], second)}", "wrong_direction"), (f"{walked} {unit} {corner(compass[start], second)}", "adds_legs")]
        steps.append(f"√({a}² + {b}²) = {c} {unit}, and both parts together point {corner(compass[start], second)}.")
        ask = "How far is that from the start, and in which direction?"
    else:
        right = f"{c} {unit}"
        wrong = [(f"{a + b} {unit}", "adds_legs"), (f"{walked} {unit}", "adds_legs"), (f"{abs(b - a)} {unit}", "wrong_direction"), (f"{b} {unit}", "stops_early"), (f"{a + extra} {unit}", "stops_early")]
        steps.append(f"The two directions meet at a right angle: √({a}² + {b}²) = {c} {unit}.")
        ask = "How far is that from the start, in a straight line?"
    return {"stem": f"{name} {path}. {ask}", "steps": steps, **_choices(rng, right, wrong)}


DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def weekday(rng, level):
    today, ahead = rng.randrange(7), rng.randrange(*{1: (8, 30), 2: (30, 100), 3: (100, 400), 4: (30, 200), 5: (200, 900)}[level])
    back = level >= 2 and rng.random() < 0.5
    shift, twist = -ahead if back else ahead, rng.randrange(1, 4) if level >= 4 else 0
    _need(ahead % 7)
    said = f"{'The day before yesterday' if twist == 2 else 'Yesterday' if twist == 1 else 'Tomorrow'}" if twist else "Today"
    offset = {0: 0, 1: -1, 2: -2, 3: 1}[twist]
    verb = "is" if twist in (0, 3) else "was"
    named = DAYS[(today + offset) % 7]
    right = DAYS[(today + shift) % 7]
    steps = ([f"So today is {DAYS[today]}."] if twist else []) + [f"{ahead} ÷ 7 leaves {ahead % 7}; whole weeks change nothing.", f"{ahead % 7} {'back' if back else 'on'} from {DAYS[today]} is {right}."]
    wrong = [(DAYS[(today - shift) % 7], "wrong_direction"), (DAYS[(today + shift + 1) % 7], "one_step_too_many"), (DAYS[(today + shift - 1) % 7], "stops_early"), (DAYS[(today + offset + shift) % 7], "stops_early"), (DAYS[(today + shift + 2) % 7], "one_step_too_many")]
    return {"stem": f"{said} {verb} {named}. What day {'was it' if back else 'will it be'} {ahead} days {'ago' if back else 'from today'}?", "steps": steps, **_choices(rng, right, wrong)}


def family(rng, level):
    """A small family tree; the answer is read off the tree, not off the wording."""
    boys, girls = ["Arun", "Bilal", "Carlos", "Deepak", "Emil", "Farhan", "Gopal"], ["Anita", "Bina", "Clara", "Divya", "Elena", "Fatima", "Gauri"]
    rng.shuffle(boys)
    rng.shuffle(girls)
    sex, names = {}, {"m": iter(boys), "f": iter(girls)}

    def person(s=None):
        s = s or rng.choice("mf")
        name = next(names[s])
        sex[name] = s
        return name

    def word(name, pair):
        return pair[0] if sex[name] == "m" else pair[1]

    top, one, two = person(), person(), person()  # one and two are the children of top
    child, cousin = person(), person()
    parent, kid, sibling = ("father", "mother"), ("son", "daughter"), ("brother", "sister")
    # Someone whose answer depends on being a man or a woman must be described as one.
    facts = [f"{top} is the {word(top, parent)} of {one}." if level == 5 else f"{one} is the {word(one, kid)} of {top}."]
    if level == 1:
        a, b, right = child, top, ("grandson", "granddaughter")
        facts.append(f"{child} is the {word(child, kid)} of {one}.")
        path = f"{top} → {one} → {child}"
        near = [("great-grandson", "great-granddaughter"), kid, ("nephew", "niece")]
    elif level <= 3:
        a, b, right = (two, child, ("uncle", "aunt")) if level == 2 else (child, two, ("nephew", "niece"))
        facts += [f"{two} is the {word(two, sibling)} of {one}.", f"{child} is the {word(child, kid)} of {one}."]
        path = f"{one} and {two} are both children of {top}; {child} is a child of {one}"
        near = [parent, ("grandfather", "grandmother"), ("cousin", "cousin")] if level == 2 else [kid, ("grandson", "granddaughter"), ("cousin", "cousin")]
    else:
        a, b, right = (cousin, child, ("cousin", "cousin")) if level == 4 else (top, cousin, ("grandfather", "grandmother"))
        facts += [f"{two} is the {word(two, sibling)} of {one}.", f"{child} is the {word(child, kid)} of {one}.", f"{two} is the {word(two, parent)} of {cousin}."]
        path = f"{one} and {two} are both children of {top}; {child} belongs to {one}, {cousin} to {two}"
        near = [sibling, ("nephew", "niece"), ("uncle", "aunt")] if level == 4 else [("uncle", "aunt"), parent, ("great-grandfather", "great-grandmother")]
    rng.shuffle(facts)
    answer = word(a, right)
    wrong = [(word(a, w), "one_step_too_many" if w[0].startswith("great") else "wrong_person") for i, w in enumerate(near)]
    if right[0] != right[1]:
        wrong.insert(1, (right[1] if sex[a] == "m" else right[0], "wrong_person"))
    return {"stem": f"{' '.join(facts)} How is {a} related to {b}?", "steps": [f"Draw the tree: {path}.", f"So {a} is {b}'s {answer}."],
            **_choices(rng, answer.capitalize(), [(w.capitalize(), m) for w, m in wrong])}


# --- pseudocode --------------------------------------------------------------
# The answer is what the program does when run; each wrong option is the same
# program run with one misreading.

def loop_trace(rng, level):
    """One small program, built from parts: what the loop counts over, a condition, and two changes in a set order."""
    n, start, k = rng.randrange(4, 9), rng.randrange(0, 9), rng.randrange(2, 5)
    by = 1 if level < 3 else rng.choice([1, 2])
    adds = {"i": lambda i: i, f"i * {k}": lambda i: i * k, "i * i": lambda i: i * i, f"i + {k}": lambda i: i + k}
    texts = rng.sample(list(adds), 2)
    if level == 1:
        texts = [rng.choice(["i", f"i + {k}"])] * 2
    grow = level >= 4
    first = rng.randrange(1, 4) if level >= 2 else 1

    def run(a=first, b=n, swap=False, late=False):
        total, trace = start, []
        for i in range(a, b + 1, by):
            hit = (i % k == 0) != swap
            if level == 3:
                total += adds[texts[0]](i) if hit else 1
            elif grow:
                moves = [lambda t, i=i: t - i, lambda t: t * 2]
                for move in reversed(moves) if late else moves:
                    total = move(total)
                if level == 5 and hit:
                    total = total - adds[texts[0]](i)
            else:
                total += adds[texts[0]](i)
            trace.append(f"i = {i}: total = {total}")
        return total, trace

    plus = f"total = total + {texts[0]}"
    body = ([plus] if level <= 2 else [f"if i mod {k} = 0", f"    {plus}", "else", "    total = total + 1"] if level == 3 else
            ["total = total - i", "total = total * 2"] + ([f"if i mod {k} = 0", f"    total = total - ({texts[0]})"] if level == 5 else []))
    loop = f"for i from {first} to {n}" + (f" in steps of {by}" if by > 1 else "")
    right, trace = run()
    _need(len(trace) >= 3 and abs(right) < 2000)
    wrong = [(run(b=n - by)[0], "loop_bounds"), (run(b=n + by)[0], "loop_bounds"), (run(a=first + by)[0], "loop_bounds")]
    if level in (3, 5):
        wrong.insert(0, (run(swap=True)[0], "wrong_branch"))
    if grow:
        wrong.insert(0, (run(late=True)[0], "order_of_lines"))
    wrong.append((right - start, "order_of_lines"))
    return {"stem": "What does this print? The loop includes both ends.", "code": "\n".join([f"total = {start}", loop, *(f"    {x}" for x in body), "print total"]),
            "steps": [*trace, f"It prints {right}."], **_choices(rng, str(right), [(str(w), m) for w, m in wrong])}


def recursion_trace(rng, level):
    n, base, k, j = rng.randrange(4, 8), rng.randrange(1, 8), rng.randrange(2, 6), rng.randrange(1, 6)
    two = level >= 4
    _need(not two or n <= 6)
    shape = rng.choice({1: ["+n", "+k"], 2: ["+kn", "+n-j"], 3: ["*k-n", "*k+j"], 4: ["fib", "fib2", "kfib"], 5: ["fib+k", "fib2-j", "kfib"]}[level])
    text, step = {
        "+n": ("f(n - 1) + n", lambda f, m: f(m - 1) + m), "+k": (f"f(n - 1) + {k}", lambda f, m: f(m - 1) + k),
        "+kn": (f"f(n - 1) + {k} * n", lambda f, m: f(m - 1) + k * m), "+n-j": (f"f(n - 1) + n - {j}", lambda f, m: f(m - 1) + m - j),
        "*k-n": (f"f(n - 1) * {k} - n", lambda f, m: f(m - 1) * k - m), "*k+j": (f"f(n - 1) * {k} + {j}", lambda f, m: f(m - 1) * k + j),
        "fib": ("f(n - 1) + f(n - 2)", lambda f, m: f(m - 1) + f(m - 2)), "fib2": ("2 * f(n - 1) + f(n - 2)", lambda f, m: 2 * f(m - 1) + f(m - 2)),
        "kfib": (f"f(n - 1) + {k} * f(n - 2)", lambda f, m: f(m - 1) + k * f(m - 2)),
        "fib+k": (f"f(n - 1) + f(n - 2) + {k}", lambda f, m: f(m - 1) + f(m - 2) + k),
        "fib2-j": (f"2 * f(n - 1) - f(n - 2) + {j}", lambda f, m: 2 * f(m - 1) - f(m - 2) + j),
    }[shape]

    def run(m, stop=1, base=base):
        return base if m <= stop else step(lambda x: run(x, stop, base), m)

    right = run(n)
    _need(abs(right) < 5000)
    wrong = [(run(n - 1), "stops_early"), (run(n, stop=2), "loop_bounds"), (run(n, stop=0), "loop_bounds"), (run(n + 1), "one_step_too_many"), (run(n, base=0), "order_of_lines")]
    return {"stem": f"What does f({n}) return?", "code": f"function f(n)\n    if n <= 1\n        return {base}\n    return {text}",
            "steps": ["Work up from the smallest call.", *(f"f({m}) = {run(m)}" for m in range(0 if two else 1, n + 1))], **_choices(rng, str(right), [(str(w), m) for w, m in wrong])}


def list_trace(rng, level):
    """A list walked by position, counted from 0."""
    size = 4 + (level + 1) // 2
    xs = rng.sample(range(1, 30), size)
    kind = rng.choice({1: ["largest", "count"], 2: ["largest", "count", "gap"], 3: ["gap", "swap"], 4: ["swap", "bubble"], 5: ["bubble", "stack"]}[level])
    cut = rng.randrange(8, 20)
    pos = rng.randrange(1, size - 1)

    def largest(a=0, less=False):
        best = xs[a]
        for x in xs[a + 1:]:
            best = min(best, x) if less else max(best, x)
        return best

    def swapped(late=False):
        ys = list(xs)
        for i in range(size - 1):
            if late:  # reads the old values, as if every swap happened at once
                ys[i] = xs[i + 1]
            else:
                ys[i], ys[i + 1] = ys[i + 1], ys[i]
        return ys

    def bubbled(passes=1, down=False):
        ys = list(xs)
        for _ in range(passes):
            for i in range(size - 1):
                if (ys[i] > ys[i + 1]) != down:
                    ys[i], ys[i + 1] = ys[i + 1], ys[i]
        return ys

    shown = f"xs = [{', '.join(map(str, xs))}]"
    last = size - 1
    if kind == "largest":
        value, code = largest() - xs[pos], ["best = xs[0]", f"for i from 1 to {last}", "    if xs[i] > best", "        best = xs[i]", f"print best - xs[{pos}]"]
        steps = [f"best ends as the largest value, {largest()}.", f"Counting from 0, xs[{pos}] is {xs[pos]}.", f"{largest()} - {xs[pos]} = {value}."]
        wrong = [(largest() - xs[pos - 1], "loop_bounds"), (largest(), "stops_early"), (largest(less=True) - xs[pos], "wrong_branch"), (largest() - xs[pos + 1], "loop_bounds")]
    elif kind == "count":
        def count(ys, flip=False):
            return sum(i for i, x in enumerate(ys) if (x > cut) != flip)
        value, code = count(xs), ["s = 0", f"for i from 0 to {last}", f"    if xs[i] > {cut}", "        s = s + i", "print s"]
        steps = [f"Positions holding more than {cut}: {', '.join(str(i) for i, x in enumerate(xs) if x > cut) or 'none'}.", f"It adds the positions, not the values: {value}."]
        many = sum(x > cut for x in xs)
        wrong = [(value + many, "loop_bounds"), (sum(x for x in xs if x > cut), "wrong_row"), (count(xs, True), "wrong_branch"), (many, "stops_early")]
    elif kind == "gap":
        gaps = [abs(b - a) for a, b in pairwise(xs)]
        value, code = max(gaps), ["best = 0", f"for i from 1 to {last}", "    d = xs[i] - xs[i - 1]", "    if d < 0", "        d = -d", "    if d > best", "        best = d", "print best"]
        steps = [f"Gaps between neighbours: {', '.join(map(str, gaps))}.", f"The largest is {value}."]
        wrong = [(max(xs) - min(xs), "wrong_row"), (max(b - a for a, b in pairwise(xs)), "wrong_branch"), (gaps[-1], "order_of_lines"), (min(gaps), "wrong_branch"), (sorted(gaps)[-2], "stops_early")]
    elif kind in ("swap", "bubble"):
        ys = swapped() if kind == "swap" else bubbled()
        test = [] if kind == "swap" else ["    if xs[i] > xs[i + 1]"]
        value, code = ys[pos], [f"for i from 0 to {last - 1}", *test, f"    {'    ' if test else ''}swap xs[i] and xs[i + 1]", f"print xs[{pos}]"]
        steps = [f"After the loop the list is {', '.join(map(str, ys))}.", f"Counting from 0, position {pos} holds {value}."]
        other = swapped(True) if kind == "swap" else bubbled(size)
        wrong = [(xs[pos], "stops_early"), (ys[pos - 1], "loop_bounds"), (ys[pos + 1], "loop_bounds"), (other[pos], "one_step_too_many"), (bubbled(down=True)[pos], "wrong_branch"), (xs[pos - 1], "wrong_direction")]
    else:
        pops, stack, queue, code, trace = rng.randrange(1, 3), [], [], ["s = empty stack"], []
        for i, x in enumerate(xs):
            stack.append(x)
            queue.append(x)
            code.append(f"push {x}")
            if i in (1, 1 + pops):
                trace.append(f"pop removes {stack.pop()}, the last one in.")
                queue.pop(0)
                code.append("pop")
        code.append("pop")
        trace.append(f"pop removes {stack.pop()}, the last one in.")
        value, under = stack[-1], stack[-2]
        code.append("print the top of s")
        steps = [*trace, f"The top is now {value}."]
        shown = ""
        wrong = [(queue[1], "wrong_direction"), (queue[0], "wrong_direction"), (under, "one_step_too_many"), (xs[-1], "stops_early"), (stack[0], "wrong_direction")]
    return {"stem": "What does this print?" + ("" if kind == "stack" else " Positions count from 0, and loops include both ends."),
            "code": "\n".join(([shown] if shown else []) + code), "steps": steps, **_choices(rng, str(value), [(str(w), m) for w, m in wrong])}


KINDS = {
    "successive_change": ("numerical", "Percentages", successive_change),
    "before_the_change": ("numerical", "Percentages", before_the_change),
    "ratio_share": ("numerical", "Ratios", ratio_share),
    "average_speed": ("numerical", "Speed and time", average_speed),
    "shared_work": ("numerical", "Work and time", shared_work),
    "compound_interest": ("numerical", "Interest", compound_interest),
    "two_picks": ("numerical", "Probability", two_picks),
    "table_reading": ("numerical", "Tables", table_reading),
    "missing_average": ("numerical", "Averages", missing_average),
    "number_series": ("logical", "Series", number_series),
    "syllogism": ("logical", "Statements", syllogism),
    "seating": ("logical", "Arrangements", seating),
    "letter_code": ("logical", "Codes", letter_code),
    "walk_home": ("logical", "Directions", walk_home),
    "weekday": ("logical", "Calendar", weekday),
    "family": ("logical", "Family", family),
    "loop_trace": ("pseudocode", "Loops", loop_trace),
    "recursion_trace": ("pseudocode", "Recursion", recursion_trace),
    "list_trace": ("pseudocode", "Lists", list_trace),
}
SECTIONS = ("numerical", "logical", "pseudocode")


def make(kind: str, level: int, seed: int) -> dict:
    """The question for these three values, always the same one."""
    section, topic, build = KINDS[kind]
    rng = random.Random(f"{kind}:{level}:{seed}")
    for _ in range(TRIES):
        try:
            return {"kind": kind, "section": section, "topic": topic, "level": level, "seed": seed, **build(rng, level)}
        except _Again:
            continue
    raise RuntimeError(f"no clean {kind} question at level {level}")
