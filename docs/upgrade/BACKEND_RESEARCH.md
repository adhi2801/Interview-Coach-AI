# Backend research: retry-safe requests, circuit breakers, AI call records

Read on 2026-12-24, for AUDIT.md section 26 items 10 and 11 and the tracing/cost item.

How each source was read matters, so it is marked:

- **full**: the page's own text was read.
- **raw**: the source text itself was read, only the parts named.
- **summary**: the original page was fetched, but by a tool that returns a model-written summary of it. Quotes come from that summary and were not checked against the page by eye.

## 1. Retry-safe requests

| Source | Date | Read |
| --- | --- | --- |
| [IETF draft-ietf-httpapi-idempotency-key-header-09](https://datatracker.ietf.org/doc/html/draft-ietf-httpapi-idempotency-key-header) | 2026-11-21, expires 2027-05-25. Still an Internet-Draft, not an RFC | raw: all of section 2, from [the text version](https://www.ietf.org/archive/id/draft-ietf-httpapi-idempotency-key-header-09.txt). Section 5 (security): summary |
| [Stripe API reference, idempotent requests](https://docs.stripe.com/api/idempotent_requests) | undated, as served 2026-12-24 | full |
| [Brandur Leach, Implementing Stripe-like idempotency keys in Postgres](https://brandur.org/idempotency-keys) | 2017-10-27 | summary, with the locking code and the 72-hour advice checked in the page itself |
| [Stripe blog, Designing robust and predictable APIs with idempotency](https://stripe.com/blog/idempotency) | 2017-02-22 | summary |

What they say, and what was decided:

| Finding | Decision here |
| --- | --- |
| Draft: 400 for a missing key, 422 for a key reused with a different payload, 409 while the first request is still running | Same codes. The header stays optional, so a missing key is not an error; 400 is used for a malformed one |
| Draft: the value is a quoted string. Stripe's example sends it bare | Both accepted, same key |
| Draft: low-entropy keys can be guessed; publish a format, validate it, and combine the key with something about the client | 16 to 128 letters, digits, `-` or `_`; unique per user, so another person's key is never even looked up |
| Draft: fingerprint the payload | SHA-256 of method, path and validated body |
| Stripe v1 replays every result, 500s included, but does not save validation failures or concurrency conflicts. Its v2 runs failed work again | Closer to v2: only success is saved. Every write here commits together with the saved answer, so a failed request has changed nothing and can be run again |
| Brandur: commit local state in atomic phases around each outside call, with recovery points | One phase is enough: outside calls first, then all writes and the saved answer in one transaction. No recovery points |
| Brandur: a lock older than a timeout may be taken over | 5 minutes. The old request carries a claim id that no longer matches, so if it wakes up its transaction is rolled back |
| Stripe removes keys after at least 24 hours; Brandur suggests 24 to 72 | 24 hours, deleted as new keys arrive, and with the account |

Limits, stated plainly:

- If the process dies after the AI has been paid but before the commit, a retry pays the AI again. The person is still scored and rated once.
- `/answer/submit` answers with a job id. Replaying the key returns the same job even if scoring later failed, so "try again" after a failed job needs a new key.
- The `Idempotent-Replayed` response header is this app's own choice. It is not in the draft.

## 2. Circuit breakers

| Source | Date | Read |
| --- | --- | --- |
| [Microsoft, Circuit Breaker pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker) | updated 2026-11-24 | full |
| [Martin Fowler, CircuitBreaker](https://martinfowler.com/bliki/CircuitBreaker.html) | 2014-03-06 | summary, with the date and the half-open state checked in the page itself |
| [Amazon, Timeouts, retries and backoff with jitter](https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter) (moved from the Builders' Library) | 2019-12-05 | summary |

| Finding | Decision here |
| --- | --- |
| Microsoft: closed, open, half-open; failures counted in a time window; a limited number of trial calls | 5 failures in a row within 60 s, then 30 s closed off, then one trial call. Redis: 3 failures and 15 s, because it is cheap to test and always has a fallback. These numbers are judgement, not measured |
| Microsoft: retries go through the breaker and stop when it says the fault is not transient | Each attempt passes the breaker; "circuit open" is never retried |
| Microsoft: a breaker does not help if the timeout is too long | Redis had no read timeout (redis-py waits forever by default): now 1 s. Judge0: 25 s down to 10 s. AI: no new attempt starts after 45 s, so a silent provider costs about 60 s, not 90 s |
| Fowler: not every error should trip it; log state changes and expose the state | Only no answer, 5xx, 429 and (code runner) 401/403 count. State changes are logged and shown in the admin report |
| Amazon argues against breakers: they add modes that are hard to test and can slow recovery; it prefers token-bucket retry limits | Taken as a warning, not followed: this app is one process whose dependencies people wait on, and the switch to a fallback is the goal. The failure tests switch each dependency off and back on |
| Amazon: retry at one layer only | Already so (`llm/retry.py`) |

State is per process on purpose: sharing it through Redis would fail when Redis does. No library was added; the breaker is about 100 lines and needs no more.

The login and request limiter (slowapi) is not behind this breaker. It has its own switch to per-process memory and its own re-check, tested in `test_abuse_limits.py`.

What a failure means also changed. A sandbox that cannot run the code used to be recorded as failed tests, which lowered the rating. It is now a 503, nothing is saved and the allowance is given back.

## 3. AI call records

| Source | Date | Read |
| --- | --- | --- |
| [OpenTelemetry GenAI conventions, client inference](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/client-inference.md) and its [span page](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/registry/spans/gen_ai.client.inference.md) | main at 984cd33, 2026-12-23; v0.1.0 released 2026-11-21 | raw: status, attribute tables |
| [The same project's guidance on capturing content](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/README.md) | same | raw: that section |

- Every page is marked Development, so names can still change. No OpenTelemetry dependency; the columns map onto their names if an exporter is wanted later: `feature` has no counterpart, `model` is `gen_ai.request.model`, `input_tokens` / `output_tokens` / `cache_read_input_tokens` are `gen_ai.usage.*`, `error_type` is `error.type` (the one stable name). Note that this app's `input_tokens` excludes cached tokens, as the Anthropic API reports them.
- No cost attribute was found on the inference span page, so cost stays our own, priced by `ai_budget.py`.
- Their guidance says prompts and replies are sensitive and SHOULD NOT be captured by default. Here they are not stored at all, and neither is the user id; the request id leads to the logs.
- Percentiles are nearest-rank, computed in Python over at most 31 days, so the same code runs on Postgres and on the tests' SQLite.
- Rows are written in the request, in one short transaction, and deleted after 90 days. That is a few milliseconds beside a call that takes seconds (an estimate, not measured).
- Admin access is a list of account ids in `ADMIN_USER_IDS`. Emails were rejected because signup does not verify them. Unset means nobody.

## 4. Scoring queue

Read on 2026-12-24 as search summaries, not full pages.

| Finding | Decision here |
| --- | --- |
| In-process background tasks die with the process ([FastAPI discussion](https://github.com/fastapi/fastapi/discussions/16297), community answers, not official documentation) | The job's row holds the submitted answer, so another process can score it |
| PostgreSQL itself can be the queue ([Prisma](https://www.prisma.io/blog/you-dont-need-a-job-queue-postgres-already-has-skip-locked.md), July 2026; a database vendor) | No Celery and no new service. Jobs are few and long, and the database is already there |
| `SKIP LOCKED` suits several consumers on a queue-like table ([PostgreSQL manual](https://www.postgresql.org/docs/current/sql-select.html)) | Not needed: a job is claimed by id with one conditional `UPDATE`, which only one worker can win |
| A renewable lease shows that a worker has died; retries cannot undo effects outside the database ([write-up](https://blog.master.dev/?p=10923)) | 45 s lease, renewed every 15 s. Only the current claim may write the result, so a slow worker cannot score twice |

Checked on PostgreSQL 16: 8 threads made 320 claims on 40 jobs, and each job was claimed once. A worker process was killed while holding a job, and the job was picked up after its lease ran out (2 s in the check). The migration ran up, down and up.

Limits, stated plainly:

- After a crash the person waits up to about 55 s more (lease plus one sweep), and the AI may be paid twice for that answer. A job is tried at most twice and ends after 3 minutes.
- The first attempt still runs in the web process, so heavy load is not moved to another machine.
- The lease, sweep and attempt numbers are judgement, not measured.
- A failed job gives the daily allowance back, except when the model read the answer and declined to score it.
