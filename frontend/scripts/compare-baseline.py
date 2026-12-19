"""Compare UI performance runs against the baseline.

usage: python scripts/compare-baseline.py BASELINE_DIR RUN_DIR [RUN_DIR ...]

Each directory holds a metrics.json written by e2e/baseline.spec.js. Several
run directories are combined by median, so one noisy run cannot decide.
A page counts as worse when its median LCP or TBT is more than 5% and more
than 50 ms above the baseline; the exit code is the number of such pages.
"""
import json
import statistics
import sys
from pathlib import Path


def load(d):
    return {(r["profile"], r["page"]): r for r in json.loads((Path(d) / "metrics.json").read_text(encoding="utf8"))}


def main():
    base = load(sys.argv[1])
    runs = [load(d) for d in sys.argv[2:]]
    worse = []
    print(f"{'page':22}{'profile':9}{'LCP':>16}{'TBT':>16}{'JS KB':>13}")
    for key in sorted(base):
        if not all(key in r for r in runs):
            continue
        b = base[key]
        row = []
        for m in ("lcp", "tbt"):
            med = statistics.median(r[key][m] for r in runs)
            row.append(f"{b[m]:>7.0f}>{med:<7.0f}")
            if med > b[m] * 1.05 and med - b[m] > 50:
                worse.append((key, m, b[m], med))
        js = runs[0][key]["js_kb"]
        print(f"{key[1]:22}{key[0]:9}{row[0]:>16}{row[1]:>16}{b['js_kb']:>6}>{js:<6}")
    print("\nworse than baseline:" if worse else "\nno page is worse than baseline")
    for (profile, page), m, b, med in worse:
        print(f"  {page} {profile} {m.upper()} {b:.0f} > {med:.0f} ms")
    sys.exit(len(worse))


if __name__ == "__main__":
    main()
