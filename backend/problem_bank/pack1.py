"""
A second proof for the first 15 problems (data/verified_problems.json).

They were written before the packs had brute forces, so nothing independent had
ever checked them, and two were wrong. For each: `small(r)` builds one small
valid input and `brute` is a slow, different program that must print the same
as the reference solution on it. Large inputs for the same problems are in
large.py. scripts/build_code_checks.py runs all of it.
"""

from problem_bank.large import ints, lines

PROOF = {}  # slug -> (small, brute)


def prove(slug, small, brute):
    PROOF[slug] = (small, brute)


def tree(r, n):
    """Level-order tokens of a random tree of n nodes, without trailing nulls."""
    if not n:
        return "null"
    out, open_places, left = [str(r.randint(-9, 9))], 2, n - 1
    while left:
        nxt = 0
        for i in range(open_places):
            if left and (r.random() < 0.6 or (nxt == 0 and i == open_places - 1)):
                out.append(str(r.randint(-9, 9)))
                left -= 1
                nxt += 2
            else:
                out.append("null")
        open_places = nxt
    while out[-1] == "null":
        out.pop()
    return " ".join(out)


prove("binary-tree-level-order-traversal", lambda r: tree(r, r.randint(0, 9)), '''
t = input().split()
wide = 1
while t and wide:
    row, t = [x for x in t[:wide] if x != "null"], t[wide:]
    if row:
        print(*row)
    wide = 2 * len(row)
''')

prove("server-upgrade-chain", lambda r: (lambda n: lines(n, *(f"{r.randint(1, 9)} {r.randint(1, 9)}" for _ in range(n))))(r.randint(1, 9)), '''
n = int(input())
s = [tuple(map(int, input().split())) for _ in range(n)]
best = 0
for mask in range(1, 1 << n):
    c = [s[i] for i in range(n) if mask >> i & 1]
    if all(a[0] < b[0] and a[1] < b[1] for a, b in zip(c, c[1:])):
        best = max(best, len(c))
print(best)
''')


def services(r):
    n = r.randint(1, 6)
    names = r.sample(["api", "auth", "cache", "db", "mail", "search", "web"], n)
    rank = r.sample(range(n), n)
    pairs = [(a, b) for a in range(n) for b in range(n) if a != b and (rank[a] > rank[b] or r.random() < 0.08) and r.random() < 0.45]
    pairs = [(a, b) for i, (a, b) in enumerate(pairs) if (b, a) not in pairs[:i]]
    return lines(f"{n} {len(pairs)}", *names, *(f"{names[a]} {names[b]}" for a, b in pairs))


prove("microservice-deployment-order", services, '''
import sys
from itertools import permutations
d = sys.stdin.read().split()
n, m = int(d[0]), int(d[1])
names, p = d[2:2 + n], d[2 + n:]
needs = list(zip(p[::2], p[1::2]))
for order in permutations(names):  # in the order listed, so the first that works is the one asked for
    at = {s: i for i, s in enumerate(order)}
    if all(at[b] < at[a] for a, b in needs):
        print("\\n".join(order))
        break
else:
    print("impossible")
''')


def configs(r):
    size = r.randint(1, 3)
    word = lambda: "".join(r.choice("abc"[:3 if size < 3 else 2]) for _ in range(size))  # noqa: E731
    start, target = word(), word()
    while target == start:
        target = word()
    safe = sorted({word() for _ in range(r.randint(0, 8))} | ({target} if r.random() < 0.8 else set()))
    r.shuffle(safe)
    return lines(start, target, len(safe), *safe)


prove("network-protocol-migration", configs, '''
import sys
d = sys.stdin.read().split()
start, target, safe = d[0], d[1], set(d[3:])
best = [0]
def go(at, used, steps):
    if at == target:
        best[0] = steps if not best[0] else min(best[0], steps)
        return
    for w in safe - used:
        if sum(a != b for a, b in zip(at, w)) == 1:
            go(w, used | {w}, steps + 1)
go(start, {start}, 0)
print(best[0])
''')

prove("city-flood-water-volume", lambda r: ints(r.randint(0, 6) for _ in range(r.randint(1, 10))), '''
h = list(map(int, input().split()))
w = [min(max(h[:i + 1]), max(h[i:])) - h[i] for i in range(len(h))]
print(sum(w))
print(*w)
''')


def bucket(r):  # quarter seconds, so no sum depends on rounding
    n = r.randint(1, 8)
    at, rows = 0, []
    for _ in range(n):
        at += r.choice((0, 0, 1, 1, 2, 4, 9))
        rows.append(f"{r.choice(('alice', 'bob'))} {at / 4}")
    return lines(f"{n} {r.randint(1, 3)} {r.randint(1, 3)}", *rows)


prove("design-token-bucket-rate-limiter", bucket, '''
from fractions import Fraction as F
n, cap, rate = map(int, input().split())
past = {}
for _ in range(n):
    who, t = input().split()
    past.setdefault(who, []).append([F(t), 0])
    tokens, last = F(cap), F(0)
    for seen in past[who]:  # from the start again, every time
        tokens = min(F(cap), tokens + (seen[0] - last) * rate)
        last = seen[0]
        seen[1] = tokens >= 1
        tokens -= seen[1]
    print("ALLOW" if past[who][-1][1] else "DENY")
''')

prove("count-office-zones", lambda r: (lambda m, n: lines(f"{m} {n}", *(ints(int(r.random() < 0.55) for _ in range(n)) for _ in range(m))))(r.randint(1, 5), r.randint(1, 5)), '''
m, n = map(int, input().split())
g = [input().split() for _ in range(m)]
label = {(i, j): (i, j) for i in range(m) for j in range(n) if g[i][j] == "1"}
for _ in range(m * n):
    for i, j in label:
        label[i, j] = min(label.get(p, (99, 99)) for p in ((i, j), (i + 1, j), (i - 1, j), (i, j + 1), (i, j - 1)))
print(len(set(label.values())))
''')

prove("group-log-entries-by-signature", lambda r: " ".join("".join(r.choice("abc") for _ in range(r.randint(1, 3))) for _ in range(r.randint(1, 9))), '''
from itertools import permutations
t = input().split()
while t:
    same = {"".join(p) for p in permutations(t[0])}
    print(*[x for x in t if x in same])
    t = [x for x in t if x not in same]
''')

prove("kth-largest-server-latency", lambda r: (lambda n: lines(n, ints(r.randint(1, 20) for _ in range(n)), r.randint(1, n)))(r.randint(1, 9)), '''
n = int(input())
a = list(map(int, input().split()))
for _ in range(int(input()) - 1):
    a.remove(max(a))
print(max(a))
''')


def window(r):
    logs = [r.choice(("auth", "db", "cache")) for _ in range(r.randint(1, 10))]
    need = r.sample(["auth", "db", "cache"], r.randint(1, 3))
    return lines(" ".join(logs), len(need), *(f"{t} {r.randint(1, 2)}" for t in need))


prove("minimum-log-coverage-window", window, '''
logs = input().split()
need = [input().split() for _ in range(int(input()))]
found = [logs[i:j] for size in range(1, len(logs) + 1) for i, j in [(k, k + size) for k in range(len(logs) - size + 1)]
         if all(logs[i:j].count(t) >= int(c) for t, c in need)]
print(*(found[0] if found else []))
''')

prove("serialize-deserialize-binary-tree-distributed-cache", lambda r: tree(r, r.randint(0, 9)), "print(*input().split())")


def streams(r):
    k = r.randint(2, 5)
    rows = [sorted(r.randint(-9, 9) for _ in range(r.randint(0, 4))) for _ in range(k)]
    if not any(rows):
        rows[0] = [r.randint(-9, 9)]
    return lines(k, *(ints(row) or "empty" for row in rows))


prove("median-of-k-sorted-streams", streams, '''
import statistics
a = [int(x) for _ in range(int(input())) for x in input().split() if x != "empty"]
print(f"{statistics.median(a):.5f}")
''')


def prefixes(r):
    word = lambda: "".join(r.choice("ab") for _ in range(r.randint(1, 3)))  # noqa: E731
    n = r.randint(2, 9)
    return lines(n, f"INSERT {word()}", *(f"{r.choice(('INSERT', 'SEARCH', 'STARTSWITH'))} {word()}" for _ in range(n - 2)), f"{r.choice(('SEARCH', 'STARTSWITH'))} {word()}")


prove("autocomplete-prefix-search-engine", prefixes, '''
words = []
for _ in range(int(input())):
    op, w = input().split()
    if op == "INSERT":
        words.append(w)
    else:
        print("true" if any(x == w if op == "SEARCH" else x[:len(w)] == w for x in words) else "false")
''')

prove("longest-palindromic-log-segment", lambda r: "".join(r.choice("abc") for _ in range(r.randint(1, 10))), '''
s = input().strip()
print(max((s[i:j] for i in range(len(s)) for j in range(i + 1, len(s) + 1) if s[i:j] == s[i:j][::-1]), key=len))
''')

prove("vending-machine-minimum-coins", lambda r: lines(ints(r.sample(range(1, 10), r.randint(1, 4))), r.randint(0, 25)), '''
coins = list(map(int, input().split()))
amount = int(input())
reached, steps = {0}, 0
while amount not in reached and reached:
    reached = {a + c for a in reached for c in coins if a + c <= amount}
    steps += 1
print(steps if amount in reached else -1)
''')
