"""
Large inputs for the hand-written problems (packs 2 and 3).

The tests in the packs are small, because each was checked against a slow,
obvious program. On their own they let that same slow program pass a problem
that promises n up to 10^5. Each maker here builds one valid input of about
the asked size, shaped to hurt the obvious approach rather than at random. They
are used for the hidden speed test and, in the browser, to measure how a
person's code grows.

A maker is `make(r, n)`: r is a random.Random, n the size that grows. Its source
is also sent to the browser, so it may use only ints, lines and the standard
library. `top` is the largest size used, never above the statement's limit; for
grids n is the side.
"""

import inspect

LARGE = {}  # slug -> (maker, top, what n counts)


def ints(xs):
    return " ".join(map(str, xs))


def lines(*rows):
    return "\n".join(map(str, rows))


def large(slug, top=50_000, unit="values"):
    def add(make):
        LARGE[slug] = (make, top, unit)
        return make
    return add


def source(slug):
    """The maker as a program of its own that defines make(r, n)."""
    make = LARGE[slug][0]
    body = inspect.getsource(make)
    body = body[body.index("def "):].replace(f"def {make.__name__}(", "def make(", 1)
    return "\n\n".join([inspect.getsource(ints), inspect.getsource(lines), body])


@large("payment-reconciliation-pair")
def pair(r, n):  # even amounts, odd target: no pair, so nothing stops early
    return lines(f"{n} 77777", ints(2 * r.randint(-400000, 400000) for _ in range(n)))


@large("config-bracket-validator", unit="characters")
def brackets(r, n):  # nested to the middle: removing pairs one at a time takes n / 2 passes
    left = [r.choice("([{") for _ in range(max(1, n // 2))]
    return "".join(left) + "".join({"(": ")", "[": "]", "{": "}"}[c] for c in reversed(left))


@large("merge-maintenance-windows", 40_000, "windows")
def windows(r, n):
    return lines(n, *(f"{s} {s + r.randint(0, 9000)}" for s in (r.randint(0, 10**8) for _ in range(n))))


@large("next-warmer-reading", unit="readings")
def warmer(r, n):  # never warmer again: a search for each reading runs to the end
    return lines(n, ints(sorted((r.randint(-100, 150) for _ in range(n)), reverse=True)))


@large("best-revenue-streak")
def streak(r, n):
    return lines(n, ints(r.randint(-10000, 10000) for _ in range(n)))


@large("longest-unique-session", unit="characters")
def session(r, n):
    keys = "abcdefghijklmnopqrstuvwxyz0123456789"
    r2 = list(keys)
    out = []
    while len(out) < n:
        r.shuffle(r2)
        out += r2
    return "".join(out[:n])


@large("shard-load-product-except-self", unit="shards")
def shards(r, n):
    return lines(n, ints(r.randint(1, 99999) for _ in range(n)))


@large("rotated-release-index", 40_000, "releases")
def rotated(r, n):
    a = sorted(r.sample(range(0, 40 * n), n))
    cut = r.randrange(n)
    return lines(f"{n} {n}", ints(a[cut:] + a[:cut]), ints(r.randint(0, 40 * n) for _ in range(n)))


@large("minimum-meeting-rooms", 40_000, "meetings")
def rooms(r, n):
    return lines(n, *(f"{s} {s + r.randint(1, 10**7)}" for s in (r.randint(0, 10**7) for _ in range(n))))


@large("top-k-frequent-errors", unit="codes")
def errors(r, n):
    return lines(f"{n} 10", " ".join(f"E{min(r.randint(0, n), r.randint(0, n))}" for _ in range(n - 60)) + " " + " ".join(f"TOP{i % 10}" for i in range(60))) if n > 200 else lines(
        f"{n} 1", " ".join(f"E{i % 3}" for i in range(n)))


@large("alert-propagation-time", 40_000, "links")
def alerts(r, n):  # a long line with shortcuts that are never worth it
    nodes = max(2, n // 5)
    links = [f"{i} {i + 1} 1" for i in range(1, nodes)]
    while len(links) < n:
        u, v = sorted((r.randint(1, nodes), r.randint(1, nodes)))
        links.append(f"{u} {v} {min(10000, (v - u) + r.randint(1, 50))}")
    r.shuffle(links)
    return lines(f"{nodes} {len(links)} 1", *links)


@large("datacenter-link-components", 40_000, "links")
def components(r, n):
    return lines(f"{n} {n}", *(f"{r.randint(1, n)} {r.randint(1, n)}" for _ in range(n)))


@large("build-pipeline-stages", 40_000, "dependencies")
def stages(r, n):
    jobs = max(2, n // 2)
    return lines(f"{jobs} {n}", *("%d %d" % tuple(sorted(r.sample(range(1, jobs + 1), 2))) for _ in range(n)))


@large("config-key-ladder", 4000, "keys")
def ladder(r, n):
    keys = ["".join("abcd"[(i >> 2 * k) & 3] for k in range(6)) for i in range(4096)]
    words = r.sample(keys[1:-1], max(1, n - 1)) + [keys[-1]]
    r.shuffle(words)
    return lines(f"{keys[0]} {keys[-1]} {len(words)}", " ".join(words))


@large("lru-cache-simulator", 40_000, "operations")
def lru(r, n):
    room = max(1, n // 4)
    return lines(f"{room} {n}", *(f"PUT {i} {r.randint(0, 999)}" if i <= room else r.choice((f"GET {r.randint(0, 2 * room)}", f"PUT {r.randint(0, 2 * room)} {i}"))
                                  for i in range(n - 1)), "GET 1")


@large("rolling-hit-counter", 40_000, "operations")
def hits(r, n):  # everything inside one window
    return lines(n, *(f"{'HIT' if i % 2 == 0 else 'COUNT'} {1000 + i * 250 // n}" for i in range(n)))


@large("typo-edit-distance", 1000, "letters")
def typo(r, n):
    return " ".join("".join(r.choice("abcde") for _ in range(n)) for _ in range(2))


@large("longest-rising-latency-trend")
def rising(r, n):
    return lines(n, ints(20 * i + r.randint(-40000, 40000) for i in range(n)))


@large("coin-change-ways", 100_000, "amount")
def coins(r, n):
    kinds = r.sample(range(2, 60), 29) + [1]
    return lines(f"{len(kinds)} {n}", ints(kinds))


@large("feature-budget-knapsack", 200, "features")
def knapsack(r, n):
    return lines(f"{n} 10000", *(f"{r.randint(20, 400)} {r.randint(1, 10**6)}" for _ in range(n)))


@large("warehouse-robot-paths", 500, "rows")
def robot(r, n):
    rows = [["#" if r.random() < 0.02 else "." for _ in range(n)] for _ in range(n)]
    rows[0][0] = rows[-1][-1] = "."
    return lines(f"{n} {n}", *("".join(row) for row in rows))


@large("ring-maintenance-scheduling")
def ring(r, n):
    return lines(n, ints(r.randint(0, 10000) for _ in range(n)))


@large("decode-sms-codes", unit="digits")
def sms(r, n):
    return "".join(r.choice("12") for _ in range(n))


@large("hashtag-word-break", 3000, "letters")
def hashtag(r, n):  # every start works until the last letter, which none covers
    return lines(f"{'a' * (n - 1)}b 20", " ".join("a" * k for k in range(1, 21)))


@large("largest-capacity-rectangle", unit="racks")
def rectangle(r, n):  # rising all the way: a search from each rack runs to the end
    return lines(n, ints(sorted(r.randint(0, 10000) for _ in range(n))))


@large("sliding-window-peak-load")
def peak(r, n):  # falling, with a wide window: the largest is always about to leave
    return lines(f"{n} {max(1, n // 2)}", ints(1_000_000 - 7 * i - r.randint(0, 3) for i in range(n)))


@large("subarrays-hitting-budget")
def budget(r, n):
    return lines(f"{n} 10", ints(r.randint(-20, 20) for _ in range(n)))


@large("stale-cache-spread", 250, "rows")
def spread(r, n):  # one stale corner, so it takes 2n minutes
    rows = [[1 if r.random() < 0.97 or i == 0 or j in (0, n - 1) else 0 for j in range(n)] for i in range(n)]
    rows[0][0] = 2
    return lines(f"{n} {n}", *(ints(row) for row in rows))


@large("org-chart-common-manager", 30_000, "employees")
def org(r, n):  # two chains of managers, as deep as they go
    return lines(f"{n} {n}", ints(max(1, i - 2) for i in range(2, n + 1)), *(f"{r.randint(n // 2 + 1, n)} {r.randint(n // 2 + 1, n)}" for _ in range(n)))


@large("corrupted-packet-id", 50_001, "packets")
def packet(r, n):
    ids = r.sample(range(1, 10**6), n // 2 + 1)
    a = ids + ids[1:]
    r.shuffle(a)
    return lines(len(a), ints(a))


@large("hop-to-last-region", unit="regions")
def hop(r, n):
    return lines(n, ints(r.randint(500, 1000) for _ in range(n)))


@large("job-scheduler-cooldown", unit="jobs")
def cooldown(r, n):
    return lines(f"{n} 100", " ".join(r.choice("AAAABCDEFGHIJKLMNOPQRSTUVWXYZ") for _ in range(n)))


@large("budget-formula-calculator", unit="characters")
def formula(r, n):
    parts, size = ["7"], 1
    while size < n - 24:
        parts.append(r.choice(("+{}", "-{}", "+({}-(3-{}))", "-({}+{})")).format(r.randint(0, 999), r.randint(0, 999)))
        size += len(parts[-1])
    return "".join(parts)


@large("cheapest-route-limited-layovers", 100, "cities")
def route(r, n):
    legs = [f"{u} {v} {1 if v == u + 1 else r.randint(5000, 10000)}" for u in range(n) for v in range(n) if u != v]
    r.shuffle(legs)
    return lines(f"{n} {len(legs)} 0 {n - 1} {n - 1}", *legs)


@large("fiber-backbone-mst", 40_000, "cables")
def fiber(r, n):
    sites = max(2, n // 2)
    cables = [f"{i} {r.randint(1, i - 1)} {r.randint(1, 10**6)}" for i in range(2, sites + 1)]
    cables += [f"{r.randint(1, sites)} {r.randint(1, sites)} {r.randint(1, 10**6)}" for _ in range(n - len(cables))]
    r.shuffle(cables)
    return lines(f"{sites} {len(cables)}", *cables)


@large("max-signal-path-tree", 30_000, "relays")
def signal(r, n):
    return ints(r.randint(-1000, 1000) for _ in range(n))


@large("ship-capacity-within-days", unit="packages")
def ship(r, n):  # few days, so the answer is far above the first capacity tried
    return lines(f"{n} 5", ints(r.randint(1, 500) for _ in range(n)))


@large("running-median-latency", unit="samples")
def median(r, n):
    return lines(n, ints(r.randint(0, 10**6) for _ in range(n)))


@large("max-product-growth-window", 10_000, "days")
def product(r, n):
    return lines(n, ints(0 if i % 1500 == 1499 else 2 if i % 60 == 0 else r.choice((1, 1, -1)) for i in range(n)))


@large("split-workload-evenly", 200, "tickets")
def split(r, n):
    a = [2 * r.randint(1, 50) for _ in range(n)]
    if sum(a) % 4 == 0:
        a[0] += 2 if a[0] < 100 else -2
    return lines(n, ints(a))


@large("common-event-subsequence", 1000, "events")
def common(r, n):
    return lines(*("".join(r.choice("abcd") for _ in range(n)) for _ in range(2)))


@large("charging-station-loop", unit="stations")
def charging(r, n):  # every start but the last gets almost all the way round, then fails
    a = [r.randint(1, 9000) for _ in range(n)]
    cost = a[:]
    if n > 1:
        cost[-2] += 1
        a[-1] += 1
    return lines(n, ints(a), ints(cost))


@large("spiral-rack-inventory", 100, "rows")
def spiral(r, n):
    return lines(f"{n} {n}", *(ints(r.randint(0, 999) for _ in range(n)) for _ in range(n)))


@large("validate-permission-tree", 10_000, "nodes")
def permission(r, n):  # valid, so all of it has to be looked at
    ids, tree, stack, at, i = sorted(r.sample(range(-10**6, 10**6), n)), [0] * n, [], 0, 0
    while stack or at < n:
        while at < n:
            stack.append(at)
            at = 2 * at + 1
        at = stack.pop()
        tree[at] = ids[i]
        i += 1
        at = 2 * at + 2
    return lines(n, ints(tree))


@large("network-tree-diameter", 40_000, "machines")
def diameter(r, n):
    return lines(n, *(f"{r.randrange(i)} {i}" for i in range(1, n)))


@large("two-team-split", 40_000, "rivalries")
def teams(r, n):
    half = max(1, n // 4)
    return lines(f"{2 * half} {n}", *(f"{r.randrange(half)} {half + r.randrange(half)}" for _ in range(n)))


@large("longest-consecutive-ticket-ids", unit="tickets")
def tickets(r, n):
    a = list(range(500_000, 500_000 + n))
    r.shuffle(a)
    return lines(n, ints(a))


@large("cheapest-transit-passes", 365, "days")
def passes(r, n):
    return lines(f"{n} 7 30 95", ints(sorted(r.sample(range(1, 366), n))))


@large("fewest-palindrome-segments", 1200, "letters")
def palindromes(r, n):
    return "".join(r.choice("aaab") for _ in range(n))


@large("kth-smallest-sorted-grid", 250, "rows")
def kth(r, n):
    down, across = (sorted(r.randint(0, 10**6) for _ in range(n)) for _ in range(2))
    return lines(f"{n} {n * n // 2 + 1}", *(ints(d + a for a in across) for d in down))


@large("merge-sorted-log-feeds", unit="timestamps")
def feeds(r, n):  # many short feeds: looking at every feed for each timestamp is slow
    count = max(1, min(10_000, n // 5))
    return lines(count, *(f"5 {ints(sorted(r.randint(0, 10**6) for _ in range(5)))}" for _ in range(count)))


@large("signed-budget-ways", 20, "items")
def signed(r, n):
    a = [r.randint(1, 50) for _ in range(n)]
    return lines(f"{n} {sum(a) % 2}", ints(a))


@large("sliding-log-rate-limiter", unit="requests")
def limiter(r, n):
    return lines(f"{n} {max(1, n // 2)} {10**9}", ints(sorted(r.randint(0, 10**6) for _ in range(n))))


@large("release-critical-path", 40_000, "dependencies")
def critical(r, n):
    tasks = max(2, n // 2)
    return lines(f"{tasks} {n}", ints(r.randint(1, 1000) for _ in range(tasks)), *("%d %d" % tuple(sorted(r.sample(range(tasks), 2))) for _ in range(n)))


@large("out-of-order-deliveries", unit="deliveries")
def deliveries(r, n):
    return lines(n, ints(r.randint(-10**6, 10**6) for _ in range(n)))


@large("next-release-version", unit="digits")
def version(r, n):
    return lines(n, ints([1, *sorted((r.randint(0, 9) for _ in range(n - 1)), reverse=True)]))


@large("largest-clear-square", 300, "rows")
def square(r, n):
    return lines(f"{n} {n}", *("".join("0" if r.random() < 0.0005 else "1" for _ in range(n)) for _ in range(n)))


@large("fewest-relay-hops", unit="relays")
def relays(r, n):
    return lines(n, ints(r.randint(500, 1000) for _ in range(n)))


@large("most-bookable-meetings", 40_000, "meetings")
def bookable(r, n):
    return lines(n, *(f"{s} {s + r.randint(1, 10**5)}" for s in (r.randint(0, 10**8) for _ in range(n))))


@large("best-circular-revenue-run")
def circular(r, n):
    return lines(n, ints(r.randint(-10000, 10000) for _ in range(n)))


@large("trading-with-cooldown", unit="prices")
def trading(r, n):
    return lines(n, ints(r.randint(0, 10000) for _ in range(n)))


@large("nearest-exit-distances", 250, "rows")
def exits(r, n):  # one exit, in a corner
    return lines(f"{n} {n}", "0" + "1" * (n - 1), *("1" * n for _ in range(n - 1)))


@large("postfix-metric-evaluator", 9_999, "tokens")
def postfix(r, n):
    out = [str(r.randint(1, 99))]
    while len(out) < n - 1:
        out += [str(r.randint(1, 99)), r.choice("+-")]
    return lines(len(out), " ".join(out))


# ------------------------------------------------ the first 15 problems

@large("binary-tree-level-order-traversal", 500, "employees")
def level_order(r, n):
    return ints(r.randint(-1000, 1000) for _ in range(n))


@large("server-upgrade-chain", 2500, "servers")
def upgrade(r, n):
    return lines(n, *(f"{i + r.randint(1, 60)} {i + r.randint(1, 60)}" for i in range(n)))


@large("microservice-deployment-order", 500, "services")
def deployment(r, n):
    order = r.sample(range(n), n)
    pairs = sorted({(order[max(a, b)], order[min(a, b)]) for a, b in ((r.randrange(n), r.randrange(n)) for _ in range(6 * n)) if a != b})
    return lines(f"{n} {len(pairs)}", *(f"svc-{i}" for i in range(n)), *(f"svc-{a} svc-{b}" for a, b in pairs))


@large("network-protocol-migration", 4000, "configurations")
def migration(r, n):
    keys = ["".join("abcd"[(i >> 2 * k) & 3] for k in range(6)) for i in range(4096)]
    safe = r.sample(keys[1:-1], max(1, n - 1)) + [keys[-1]]
    r.shuffle(safe)
    return lines(keys[0], keys[-1], len(safe), *safe)


@large("city-flood-water-volume", unit="positions")
def flood(r, n):
    return ints(r.randint(0, 100000) for _ in range(n))


@large("design-token-bucket-rate-limiter", 500, "requests")
def limiter_bucket(r, n):
    return lines(f"{n} 5 2", *(f"client{r.randrange(50)} {i / 4}" for i in range(n)))


@large("count-office-zones", 300, "rows")
def zones(r, n):
    return lines(f"{n} {n}", *(ints(int(r.random() < 0.6) for _ in range(n)) for _ in range(n)))


@large("group-log-entries-by-signature", 10_000, "tags")
def signatures(r, n):  # mostly different, so comparing with every group so far is slow
    return " ".join("".join(r.choice("abcdefghij") for _ in range(8)) for _ in range(n))


@large("kth-largest-server-latency", 500, "readings")
def kth_latency(r, n):
    return lines(n, ints(r.randint(1, 10**6) for _ in range(n)), max(1, n // 2))


@large("minimum-log-coverage-window", unit="events")
def coverage(r, n):  # the rare tag is only at the two ends
    tags = [r.choice(("auth", "db", "cache", "queue")) for _ in range(n)]
    tags[0] = tags[-1] = "deploy"
    return lines(" ".join(tags), 2, "auth 1", f"deploy {min(2, n)}")


@large("serialize-deserialize-binary-tree-distributed-cache", 500, "nodes")
def serialize(r, n):
    return ints(r.randint(-1000, 1000) for _ in range(n))


@large("median-of-k-sorted-streams", 500, "readings in each stream")
def streams(r, n):
    return lines(5, *(ints(sorted(r.randint(-10**6, 10**6) for _ in range(n))) for _ in range(5)))


@large("autocomplete-prefix-search-engine", 300, "operations")
def autocomplete(r, n):
    words = ["".join(r.choice("ab") for _ in range(30)) for _ in range(n)]
    return lines(n, *(f"{'INSERT' if i < (n + 1) // 2 else r.choice(('SEARCH', 'STARTSWITH'))} {w}" for i, w in enumerate(words)))


@large("longest-palindromic-log-segment", 1000, "letters")
def segment(r, n):
    return "a" * (n // 2) + "b" + "a" * (n - n // 2 - 1)


@large("vending-machine-minimum-coins", 10_000, "cents")
def vending(r, n):
    return lines(ints(r.sample(range(2, 1000), 50)), n)
