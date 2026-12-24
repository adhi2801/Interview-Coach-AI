# Which model grades and interviews?

Decided 2026-12-24: open models on Groq's free plan. Claude stays available with `LLM_PROVIDER=anthropic`, and is
never used unless named, so a key left in the environment cannot start a bill.

| Job | Model | Why this one |
|---|---|---|
| Scoring answers, reviewing code | `openai/gpt-oss-120b` | Strict JSON schemas [2]; not yet measured against people |
| Questions, follow-ups, hints, margin marks | `qwen/qwen3.8-27b` | Strict JSON schemas [2]; a preview model, so it has stand-ins |
| Sorting answers into topics | `openai/gpt-oss-20b` | A small job, kept off the other two models' limits |

If a model reaches its limit or is withdrawn, the next one steps in (`backend/llm/groq.py`). A grade never falls to
the smallest model. When all are used up for the day, the app says so.

## Why Groq

- **What people write is not kept by default**, apart from up to 30 days for troubleshooting or suspected abuse, with an opt-out [3].
- Gemini's free tier uses inputs to improve Google's products, and human reviewers may read them [4]. Not acceptable for interview answers.
- A local model was ruled out: a 4 GB graphics card cannot run one we would trust to grade.

## Limits to know about

- Groq's page shows 10 requests a minute, 100 a day and 200,000 tokens a day per model [1]. It does not label which
  plan that table is for; the account's own limits page is the answer.
- An answer takes about four calls over three models, so expect tens of scored answers a day, not hundreds.
- The services agreement lets a customer offer the models to end users through its own application, but it also says
  the service is "not for consumer use" [5]. Ask Groq before a real launch.

## Not measured yet

No claim is made that these grade as well as Claude or as people do. The published injection result (36 of 36 flagged)
was measured on Claude Sonnet 4.6 and does not carry over. To decide with numbers: the injection suite, repeat-run
consistency and agreement with two human raters (`backend/grader_eval/README.md`).

## Sources (read 2026-12-24)
1. https://console.groq.com/docs/rate-limits
2. https://console.groq.com/docs/structured-outputs
3. https://console.groq.com/docs/your-data
4. https://ai.google.dev/gemini-api/terms
5. https://console.groq.com/docs/legal/services-agreement
