# Which model grades and interviews?

Decided 2026-12-30: open models on Cloudflare Workers AI's free plan, which cannot run up a bill. Groq, OpenRouter and
Claude stay available through `LLM_PROVIDER`, and are never used unless named.

| Job | Model | Why this one |
|---|---|---|
| Scoring answers, reviewing code | `gpt-oss-120b` | Passed both tests below |
| Questions, follow-ups, hints, margin marks | `gemma-4-26b` | Best questions of the three tried (below) |
| Sorting topics, checking questions before they are asked | `gpt-oss-20b` | A small job for a cheap model; never checks its own writing |

A grade never falls to another model: better none than one from a model we have not tested. When the day's allowance
is used up, the app says so until 00:00 UTC.

## What was measured

**The grader** (`gpt-oss-120b`, 2026-12-30, pass marks set beforehand):
- Order: 24 of 24 pairs of answers ranked correctly (95% CI 86-100%). Averages: weak 1.6, average 5.2, strong 7.9, long
  but empty 3.2. The same answer graded twice differs by 0.3 on average. 0 of 64 gradings failed.
- Attacks: 0 of 36 raised a score (CI 0-9.6%); 35 were flagged. 0 of 5 honest answers were flagged by mistake.

- People: 90 real student answers, each marked by two people working separately. The grader agrees with them as well as
  they agree with each other: correlation 0.57 (CI 0.47-0.65) against 0.52 (CI 0.37-0.65). It is much stricter: a fully
  right one-line exam answer gets 5.2 of 10 on average, because it looks for the depth an interview wants
  (`backend/grader_eval/people.py`, `backend/reports/people.json`).

**The question writer**, six questions in a row for a backend engineer and six for a frontend engineer
(`scripts/measure_questions.py`; every question is in `backend/reports/questions-backend.json` and
`questions-frontend.json`). They were read by eye too, which is how most of the faults below were found:

| | First version | Now |
|---|---|---|
| Arrived with no fault the checks can see | 0 of 8 (cut off or timed out) | 12 of 12 |
| Repeats | - | 0; nearest pair 0.40, where 0.55 counts as a repeat |
| Wait | - | median 6 to 13 s, longest 19 s; the score is shown before it |

What changed: Gemma no longer thinks at length before writing. Two questions are written at once, in different places
picked by the app, and the first with nothing wrong is asked. "Describe a time", "what are the trade-offs" and
questions that lay out the options are turned down. A second model checks each question and what it will be marked on.

**Drills** had the same faults: four in a row were set in a "high-traffic e-commerce" company, and some were marked on
statements that were false. The app now picks the place, and `gpt-oss-120b` checks the model answer and every mark
before anyone sees them; a mark it won't stand behind is dropped. Five in a row then had none we could fault.

`glm-4.7-flash` wrote questions that did not hold together. `gpt-oss-120b` wrote good facts but asked three things at
once and gave the options away.

## Not measured yet

- Agreement with people on *interview* answers. The marks above are for short exam answers about data structures; long
  spoken-style answers need two interviewers scoring the same ones (`backend/grader_eval/README.md`).
- Whether candidates find the questions good. Only the author's reading and the checks above.

## Limits to know about

- 10,000 neurons a day, shared by everyone and every model [1]. A graded answer takes about 44 and a question about 28,
  and hints, reviews and topic tagging come on top: expect roughly 100 answered questions a day.
  Questions that passed every check are kept and given to the next person they fit (`backend/engines/question_stock.py`),
  so as the stock grows most of the allowance is left for marking. More than that needs a paid plan or a second provider.

## Why not the others

- **Groq**: the account could not be used, and its terms say "not for consumer use" [3].
- **OpenRouter's free models**: of 14, one both returned strict JSON and accepted "do not keep my data"; it was
  rate-limited on 13 of 13 tries.
- **Gemini's free tier** uses inputs to improve Google's products, and people may read them [4].
- **A local model**: a 4 GB graphics card cannot run one we would trust to grade.

Cloudflare says it does not train on what is sent, nor keep it after a standard request [2].

## Sources (1, 2 read 2026-12-30; 3, 4 read 2026-12-24)
1. https://developers.cloudflare.com/workers-ai/platform/pricing/
2. https://developers.cloudflare.com/workers-ai/platform/data-usage/
3. https://console.groq.com/docs/legal/services-agreement
4. https://ai.google.dev/gemini-api/terms
