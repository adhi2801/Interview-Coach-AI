"""
Two of the first 15 problems failed right answers. This repairs them in
data/verified_problems.json; running it again changes nothing.

  - network-protocol-migration asked for the number of changes and expected one
    more than that (it counted configurations).
  - microservice-deployment-order said any valid order is accepted, but Submit
    compares with one. The statement now names a single order.
"""

import json
from pathlib import Path

from scripts.build_code_checks import run_all

FILE = Path(__file__).resolve().parent.parent / "data" / "verified_problems.json"

ORDER_SOLUTION = '''
import heapq
import sys

def solve():
    data = sys.stdin.read().split()
    n, m = int(data[0]), int(data[1])
    services = data[2:2 + n]
    number = {name: i for i, name in enumerate(services)}

    unlocks = [[] for _ in range(n)]
    waiting_for = [0] * n
    for k in range(m):
        a, b = number[data[2 + n + 2 * k]], number[data[3 + n + 2 * k]]
        unlocks[b].append(a)
        waiting_for[a] += 1

    # Always the ready service that was listed first.
    ready = [i for i in range(n) if waiting_for[i] == 0]
    heapq.heapify(ready)
    order = []
    while ready:
        i = heapq.heappop(ready)
        order.append(services[i])
        for j in unlocks[i]:
            waiting_for[j] -= 1
            if waiting_for[j] == 0:
                heapq.heappush(ready, j)

    print("\\n".join(order) if len(order) == n else "impossible")

solve()
'''

MIGRATION_SOLUTION = '''
import sys
from collections import deque

def solve():
    data = sys.stdin.read().split()
    start, target, safe = data[0], data[1], set(data[3:])
    letters = "abcdefghijklmnopqrstuvwxyz0123456789"

    changes = {start: 0}
    queue = deque([start])
    while queue:
        config = queue.popleft()
        if config == target:
            print(changes[config])
            return
        for i in range(len(config)):
            for c in letters:
                nearby = config[:i] + c + config[i + 1:]
                if nearby in safe and nearby not in changes:
                    changes[nearby] = changes[config] + 1
                    queue.append(nearby)
    print(0)

solve()
'''


def main():
    problems = json.loads(FILE.read_text(encoding="utf-8"))
    for p in problems:
        if p["slug"] == "microservice-deployment-order":
            p["python_solution"] = ORDER_SOLUTION
            p["description"] = p["description"].replace(
                "If a valid order exists, output any one valid deployment sequence — one service name per line.",
                "If a valid order exists, print it, one service name per line. Whenever several services are ready to deploy, "
                "deploy the one that comes first in the given list, so there is exactly one right answer.")
            p["output_format"] = (
                "If a valid deployment order exists, print n lines, one service name on each. Whenever several services are ready, the one "
                'listed first in the input goes next.\nIf there is a circular dependency, print a single line containing "impossible".')
        elif p["slug"] == "network-protocol-migration":
            p["python_solution"] = MIGRATION_SOLUTION
        else:
            continue
        for case, out in zip(p["test_cases"], run_all(p["python_solution"], [c["input"] for c in p["test_cases"]]), strict=True):
            case["expected_output"] = out
    FILE.write_text(json.dumps(problems, indent=2, ensure_ascii=False), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
