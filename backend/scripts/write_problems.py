"""Writes new coding problems with the AI and keeps those that prove themselves
by running (problem_bank/writer.py). Needs Docker and the AI keys in .env.

  python -m scripts.write_problems --count 3 --difficulty 6
  python -m scripts.write_problems --measure     how alike the bank's problems are; no AI

Survivors are added to data/problems_to_read.json. Nothing there reaches the
site. After reading one, publish it with:

  python -m scripts.write_problems --publish <slug>

which moves it to data/verified_problems_written.json; that file is loaded into
the database when the app is deployed."""

import argparse
import json
import random
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
TO_READ = DATA / "problems_to_read.json"
PUBLISHED = DATA / "verified_problems_written.json"


def load(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def save(path: Path, problems: list[dict]) -> None:
    path.write_text(json.dumps(problems, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def bank() -> list[dict]:
    return [p for path in sorted(DATA.glob("verified_problems*.json")) for p in load(path)]


def publish(slug: str) -> None:
    waiting = load(TO_READ)
    chosen = [p for p in waiting if p["slug"] == slug]
    if not chosen:
        raise SystemExit(f"No problem called {slug} is waiting to be read.")
    if any(p["slug"] == slug for p in bank()):
        raise SystemExit(f"{slug} is already in the bank.")
    save(PUBLISHED, load(PUBLISHED) + chosen)
    save(TO_READ, [p for p in waiting if p["slug"] != slug])
    print(f"Published {slug}.")


def measure(encode) -> None:
    import numpy as np

    from problem_bank.writer import SAME_PROBLEM, as_text
    problems = bank()
    vectors = np.asarray(encode([as_text(p) for p in problems]), dtype=float)
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True) + 1e-12
    likeness = vectors @ vectors.T
    np.fill_diagonal(likeness, -1)
    nearest = likeness.max(axis=1)
    for i in np.argsort(-nearest)[:12]:
        print(f"{nearest[i]:.2f}  {problems[i]['title']}  ~  {problems[int(likeness[i].argmax())]['title']}")
    print(f"{int((nearest >= SAME_PROBLEM).sum())} of {len(problems)} problems in the bank are at or above {SAME_PROBLEM}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--count", type=int, default=1)
    ap.add_argument("--difficulty", type=int, default=6, choices=range(1, 11))
    ap.add_argument("--publish")
    ap.add_argument("--measure", action="store_true")
    args = ap.parse_args()
    if args.publish:
        return publish(args.publish)

    from rag.vector_store import QuestionVectorStore
    encode = QuestionVectorStore().embedder.encode
    if args.measure:
        return measure(encode)

    import llm
    from llm import cloudflare, groq, openrouter
    from problem_bank.writer import DockerSandbox, Rejected, write_one
    for service in (cloudflare, groq, openrouter):
        service.NEXT.clear()  # one model standing in for the other would be checking its own work
    client, known = llm.make_client(), bank() + load(TO_READ)
    seeds = [p for p in known if abs(p["difficulty"] - args.difficulty) <= 1] or known
    for _ in range(args.count):
        seed = random.choice(seeds)
        try:
            problem = write_one(client, seed, args.difficulty, known, DockerSandbox(), encode)
        except (Rejected, llm.LLMError) as e:
            print(f"dropped (from {seed['title']!r}): {e}")
            continue
        known.append(problem)
        save(TO_READ, [*load(TO_READ), problem])
        print(f"to read: {problem['slug']}  (needs: {problem['insight']})")


if __name__ == "__main__":
    main()
