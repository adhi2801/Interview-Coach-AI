# Questions: research, design and limits

Read on 2026-12-25. **part**: some of the text was read, the rest through a model-written summary. **search**: only a
search result's summary was read, so treat it as a lead, not a fact.

| Source | Read | What was taken from it |
|---|---|---|
| [Grading open-text legal answers, a review](https://arxiv.org/html/2610.19992v2) | part | A rubric written for the task is the strongest lever for agreement with human graders; yes/no criteria are agreed on more than fine scales; models mis-add, so sums belong in code |
| [Learnable assessment skills](https://arxiv.org/html/2605.29274v1) | part | Rubrics can hurt: on 4 of 10 items an expert's rubric did worse than none, and counting elements failed on an item that needed overall judgement |
| [Feature-constrained difficulty control](https://arxiv.org/pdf/2605.19316) | search | Asking for a level in the prompt is inconsistent; revising until constraints are met is the proposed fix |
| [CodeContests+](https://arxiv.org/html/2506.05817), [AutoCode](https://arxiv.org/pdf/2510.12803) | search | For generated coding problems: validate the inputs, and check the solution against an independent second one |
| [Sackett and others on selection methods](https://www.siop.org/tip-article/is-cognitive-ability-the-best-predictor-of-job-performance) | search | Structured interviews (planned skills, same criteria) rank highest among selection methods |
| [GitHub trees](https://docs.github.com/en/rest/git/trees), [rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) | part | 60 calls an hour without a token, so a repository costs one call. Checked against the live API |
| [Code Defense](https://gh.r-mj.com/AsadullahSamo/Code-Defense), [ai-interviewer](https://github.com/BackendNeuron/ai-interviewer) | search | Closest tools to own-code interviews. Not tried |

## What was wrong before

The best match in a bank of 60 questions was always taken, so the same role, company and level always started from the
same one, and several were textbook questions ("What is Big-O notation?").

## Decisions

| Decision | Why |
|---|---|
| Code picks the skill and the situation, least met first | A model left to choose returns to its favourites |
| One follow-up, then another skill | A strong candidate used to spend all five questions on the first one |
| Write, check, write once more with the reasons | See difficulty control above |
| The reviewer is another model than the writer | It should not mark its own work |
| No model call starts after 6 s | People are waiting. The best question so far is asked. The 6 s is judgement |
| Each question carries 4 to 6 yes/no checks, shown only after the answer is scored | A guide for the question beats a generic one, and people agree more on yes/no |
| The grader decides each check first and quotes the answer; code looks for the quote, and a claim without one loses a step | A model can say a point was made when it wasn't |
| Code adds up the checks. Technical and problem-solving scores may stand at most 2 points from that share | Counting alone failed on answers that need overall judgement, so the judgement stays, within reach of the evidence. The 2 points are judgement |

**Repeats.** `python -m scripts.measure_repeats`: 8 pairs of the same question in other words scored 0.60 to 0.94, and 8 pairs
of different questions on the same subject 0.30 to 0.49. The line is 0.55. It was set on these 16 pairs, written by
the same author, so expect worse on real ones.

## Own-code interviews

Requests go only to two fixed GitHub hosts, never follow a redirect, and have size and time limits. Nothing is run. Code that looks
like it holds a key is skipped. The model names line numbers; the server cuts those lines from the file.

## New coding problems

`python -m scripts.write_problems` writes them ahead of time, so nobody waits. Read first: AutoCode
([2510.12803](https://arxiv.org/html/2510.12803v1), its section on grading and its limits only as a summary).

| What the paper reports | What we do |
|---|---|
| Comparing a solution with a brute-force one raised correct solutions from 86% to 94% | Same comparison, and the brute force comes from another model that sees only the statement, so an unclear statement shows up as a disagreement |
| A model's rating of its own problems hardly matched people (0.07 for quality) | No model is asked whether its problem is good |
| Models mostly recombine known tricks | A problem at 0.65 likeness or more to one in the bank is dropped, and from difficulty 5 the obvious solution has to be too slow |
| 6% of solutions were still wrong after the comparison | A person reads each problem before it is published |

Model-written programs run only in a container with no network, no writable disk, and limits on memory and time. The 0.65 comes from
our 83 problems: the one pair built on the same idea scored 0.75, the next closest 0.60. One pair is thin evidence.

## Not known yet

- No coding problem has been generated yet, and nothing checks that a problem's stated difficulty is right. That needs people solving them.
- Whether grading with checks agrees with people better than before. `grader_eval/` still grades without them.
- No question from the current models has been read by a person. That needs the Groq key.
- Whether the reviewer judges levels correctly.
- Notebooks are not read, so many machine learning repositories have little to ask about.
- One commit's files are read, not its history, and we can't tell whether the repository is the person's own.
