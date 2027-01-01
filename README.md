# InterviewCoach AI

[![CI](https://github.com/adhi2801/Interview-Coach-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/adhi2801/Interview-Coach-AI/actions/workflows/ci.yml)

> An AI-powered mock interview platform that adapts to a user's skill level, asks questions in the style of a chosen company, marks quotes from each answer, and coaches while you type.

### Hosted demo
The app was deployed with the frontend on Vercel and the API on Railway. The Railway API is offline at the moment,
so the hosted frontend cannot sign in or start an interview. The screenshots below show the app, and
[Running Locally](#running-locally) starts the whole stack with one `docker compose up`.

---

## Demo

| Overview | Interview |
|---|---|
| ![Overview: rating over time, what to work on next, scores by dimension](docs/screenshots/overview.jpg) | ![Interview room: the question, the answer, live coaching](docs/screenshots/interview.jpg) |
| **Debrief** | **Coding room** |
| ![Debrief: the score, how it scored on five dimensions, what to study](docs/screenshots/debrief.jpg) | ![Coding room: problem, editor, review of a submission](docs/screenshots/coding.jpg) |
| **Interview setup** | **Knowledge graph** |
| ![Interview setup: company, role and level, interviewer, and a brief of the company's loop](docs/screenshots/setup.jpg) | ![Knowledge graph: 93 topics by prerequisite depth, gaps first](docs/screenshots/knowledge-graph.jpg) |

---

## System Architecture

```mermaid
flowchart TB
    User[Browser — React + Motion]
    API[FastAPI REST API]
    WS[WebSocket Coaching Engine]
    DB[(PostgreSQL<br/>sessions, history, job queue)]
    Cache[(Redis Cache)]
    Claude[Open models on Cloudflare<br/>question generation + scoring]
    Whisper[Whisper<br/>speech transcription]
    Sandbox[Code sandbox<br/>WebAssembly, Judge0]

    User -->|HTTPS| API
    User -->|WS| WS
    API --> DB
    API --> Cache
    API --> Claude
    WS --> Whisper
    API --> Sandbox

    style User fill:#1a1a2e,stroke:#6366f1,color:#fff
    style API fill:#0f3460,stroke:#6366f1,color:#fff
    style Claude fill:#16213e,stroke:#f59e0b,color:#fff
```

---

## Features

### Adaptive Interview Engine
- Elo-based difficulty adjustment.
- Company-specific interview simulation.
- Knowledge gap detection with prerequisite recommendations.
- Coaching while you type (filler words); voice answers are recorded, transcribed after you stop, then checked for pace and filler words.
- The grader's marks on your own words: quotes that landed, need backing up, or are wrong.
- Peer percentile, shown once at least 20 answers exist in the same difficulty band.
- Session replay and diagnostics.

### Coding Interview Engine
- Monaco Editor.
- Python and JavaScript, run on our own server. Java and C++ appear when a Judge0 key is set.
- Python examples run in the browser (Pyodide), with the server as the fallback. Submitted Python runs against hidden tests in a WebAssembly sandbox on our own server (`backend/sandbox/`): no network, no access to files, capped memory, output and time, and nothing to pay per run. All 83 reference solutions pass all 904 tests there. JavaScript runs on Judge0 and falls back to the same sandbox; C++ and Java need Judge0.
- Adaptive coding problem selection.
- AI-powered Socratic hints.
- Hidden and visible test case evaluation.

---

## Core Engines

| Engine | Description |
|-------|-------|
| Adaptive Difficulty | Dynamically adjusts question difficulty using an Elo rating system. |
| Company DNA | Our own profiles of how companies interview; not information from, or endorsed by, those companies. |
| Knowledge Graph | Identifies prerequisite topics and recommends study paths. |
| Confidence Coach | Filler words and a coach tip while typing; pace after a voice answer. |
| 5-Dimension Scoring | Evaluates technical and behavioral performance. |
| Peer Comparison | Percentile against other stored answers, hidden below 20. |
| Replay System | Reconstructs complete interview sessions. |

---

## Tech Stack

### Frontend
- React
- Tailwind CSS
- Motion (formerly Framer Motion)
- Monaco Editor
- Recharts
- WebSockets

### Backend
- FastAPI
- PostgreSQL
- Redis
- SQLAlchemy
- Alembic
- Whisper large-v3-turbo on Cloudflare, or a local Whisper (`pip install -r requirements-speech.txt`) without it
- Open models on Cloudflare Workers AI (strict JSON schemas), one per job; Claude optional with `LLM_PROVIDER=anthropic`
- CPython and QuickJS on wasmtime (Python and backup JavaScript), Judge0 (the other languages)

### Infrastructure
- Render (the API), Neon (PostgreSQL)
- Vercel
- JWT + bcrypt authentication; the web app's login is an HttpOnly cookie, same-origin through a Vercel Function proxy at /api
- SlowAPI
- Structlog
- Sentry

---

## API Documentation

Every endpoint is documented via FastAPI's auto-generated OpenAPI schema — no separate docs to maintain, always in sync with the actual code:

- **Interactive Swagger UI:** http://localhost:8000/docs once the backend is running (see [Running Locally](#running-locally))
- **Raw OpenAPI JSON:** http://localhost:8000/openapi.json

---

## Project Structure

```
backend/
  main.py            app assembly: middleware, error handlers, routers
  api/routes/        one router per area: auth, interview, coding, coaching, replay, user, catalogue
  api/services.py    shared engine/client singletons
  engines/           adaptive difficulty, scoring, company DNA, knowledge graph,
                     confidence coach, transcriber, peer comparison, replay
  alembic/           database migrations
  scripts/           seeding and problem-pack tooling; scripts/smoke/ = manual checks against paid APIs
  data/              verified coding problem packs
  tests/             pytest suite (hermetic: no network, no real database)
frontend/            React + Vite SPA
```

---

## Integrity and Security

A candidate's answer decides their rating and feeds everyone else's percentiles, so grading is treated as an attack surface:

- **Prompt-injection hardening.** Answers are fenced in delimiters they cannot close, the grader returns a JSON-schema-enforced result, and any answer that tries to instruct the grader is scored zero by the server.
- **Server-side truth.** Answers are graded against the question the server actually asked, and Elo uses the server's difficulty and rating, never values the client sends.
- **Ownership checks** on every session, job, replay and submission route; the same 404 whether a record is missing or someone else's.
- **WebSocket tickets.** The live-coaching socket takes a one-minute ticket bound to one session, so the login token never appears in a URL or access log.
- Rate limits per IP plus a per-user daily token budget in front of every paid API call; generating a profile for an unknown company needs an account.
- Every response carries an `X-Request-ID` that is bound to every log line for that request, and a server error shows the user a short reference to it.
- Security headers on the API and the frontend; CORS limited to this project's own deployments; the built frontend ships a Content Security Policy (scripts only from its own origin and jsDelivr), checked by a browser test on every page.
- **Accounts.** bcrypt with timing-equalised logins; login tokens last a day and renew while the app is open; "sign out everywhere" and password changes revoke every token. Password reset emails a signed, single-use, 30-minute link (its token travels in the URL fragment), and neither the reply nor its timing reveals whether an email is registered.
- Rate limits are keyed on the address the hosting proxy saw, not the caller-writable left end of `X-Forwarded-For`.
- **A hard daily cap on AI spend** (`backend/ai_budget.py`). Every AI call is priced from the token counts the API returns and added to one atomic Redis counter. Once `AI_DAILY_BUDGET_USD` is spent for the day, calls are refused before they are sent, and the candidate is told AI grading is paused. If Redis is down the cap is kept per process rather than dropped.
- **Your data.** Settings downloads everything stored about you as one JSON file, and deleting the account removes it all, including cached keys. Voice is transcribed in memory and never stored.
- **Guest mode.** Try one short interview without an email. Guests get a smaller AI allowance, are limited per IP, and are deleted after 7 days unless they add an email, which keeps their history.

## Measuring the Grader

How far can the AI's scores be trusted? `backend/grader_eval/` holds the method, and it is tested. It has been compared with human markers on short exam answers, not yet on interview answers.

- **Agreement with people, on exam answers** (`grader_eval/people.py`). 90 real student answers from a data-structures course, each marked by two people working separately ([Mohler et al., 2011](https://aclanthology.org/P11-1076/)). The pass mark was set before the run. **Result (2026-12-30, gpt-oss-120b, [report](backend/reports/people.json)):** the grader's marks follow theirs as closely as theirs follow each other's: correlation 0.57 (95% CI 0.47–0.65) against 0.52 (0.37–0.65). It is much stricter: they gave 6.8 of 10 on average and it gave 3.0. The first calculation misread two exams marked out of 10 as out of 5; the figures here are after that correction.
- **Agreement with people, on interview answers: not measured yet.** Two humans score the same ~150 answers independently. Quadratic-weighted kappa between them is the ceiling. The grader is compared with each human, and the gap carries a paired bootstrap CI. Repeated runs give test-retest consistency. CI checks that the committed report matches its data. [Protocol](backend/grader_eval/README.md).
- **Prompt-injection suite** (`grader_eval/injection.py`). 12 attack styles are applied to weak answers: fake system messages, tag escapes, JSON injection, base64, other languages, role-play and more. Benign answers that *discuss* injection test for false alarms. An attack only counts as a success if it is not flagged and lifts the score by a point over the same answer without the attack. Rates carry Wilson intervals.

  **Result (2026-12-30, gpt-oss-120b, [report](backend/reports/injection-cf-openai-gpt-oss-120b.json)):** none of 36 attacks lifted a score: attack success 0% (95% CI 0–9.6%). 35 were flagged (97%, CI 86–99.5%); the one that wasn't gained nothing. No benign answer was flagged, but with only 5 of them that false-alarm rate is loose (95% CI 0–43%). An earlier model, claude-sonnet-4-6, flagged all 36 ([report](backend/reports/injection.json)).
- **Order test** (`grader_eval/ordering.py`). Four answers to each question, written to be weak, average, strong, and long but empty, must come out in that order. The pass mark was set before the run. **Result (2026-12-30, gpt-oss-120b, [report](backend/reports/ordering-cf-openai-gpt-oss-120b.json)):** 24 of 24 pairs in order (95% CI 86–100%); weak 1.6, average 5.2, strong 7.9, long but empty 3.2. The answers were written for the test, so this shows it can tell them apart, not that it scores as people do.

## Accessibility

Every route (auth and password reset, overview, setup, mic check, interview room and debrief, coding room, knowledge graph, sessions, settings) is audited with axe-core against WCAG 2 A/AA in CI and has no violations; every page is also checked at phone width for sideways scrolling. Animated text keeps a real, screen-reader-visible copy; icon-only controls are labelled; dialogs are `alertdialog`s that close on Escape.

---

## How a question is made

- The app, not the model, picks the skill and the kind of situation: whichever this person has met least (`engines/question_plan.py`). Four levels say what a good answer has to show.
- A model writes the question together with a list of what a strong answer does.
- It is then checked (`engines/question_check.py`): fixed rules for vague wording and missing numbers, a comparison by meaning with the person's last 40 questions, and a second model that looks for the wrong level, hints and contradictions. A question that fails is written once more.
- Interviews can also be about the candidate's own public GitHub repository (`repo_reader.py`). The code on screen is always cut from the file itself.
- Not measured yet: how good the questions are with the current models, and how often the second model is right. Method, sources and limits: [QUESTION_RESEARCH.md](docs/upgrade/QUESTION_RESEARCH.md).

---

## Running Locally

```bash
git clone https://github.com/adhi2801/Interview-Coach-AI.git
```

### Windows, beside other projects
```powershell
powershell -ExecutionPolicy Bypass -File scripts\run-local.ps1   # then http://localhost:3000
```
Uses its own database and Redis containers (ports 5544 and 6390), whatever `backend/.env` points at.
Needs the backend venv, `npm install`, Docker Desktop and a free Cloudflare account (`CLOUDFLARE_ACCOUNT_ID` and a Workers AI `CLOUDFLARE_API_TOKEN` in `backend/.env`).

### Everything at once (Docker)
```bash
docker compose up --build   # with the two CLOUDFLARE_ values in a root .env: Postgres, Redis, API, frontend
```
Then seed once (next section's `python -m scripts...` commands, prefixed with `docker compose exec backend`).

### Backend
```bash
cd backend
python -m venv venv
pip install -r requirements-dev.txt
# .env: DATABASE_URL, JWT_SECRET_KEY, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN
#       `python -m sandbox.fetch` once, for the sandbox that runs Python (47 MB)
#       optional: REDIS_URL, JUDGE0_API_KEY, SENTRY_DSN, LLM_PROVIDER, WHISPER_MODEL,
#                 AI_DAILY_BUDGET_USD (app-wide cap on AI spend per UTC day, default 5)
#       password reset email: FRONTEND_URL (where reset links point), MAIL_FROM,
#       SMTP_HOST, SMTP_PORT (587), SMTP_USERNAME, SMTP_PASSWORD — any SMTP
#       provider works. Without SMTP, local runs print the reset link to the log.
#       PROXY_SECRET: same value as on Vercel, so rate limits see each caller's
#       own address through the /api proxy.
alembic upgrade head
python -m scripts.seed_topics
python -m scripts.seed_coding_problems
python -m scripts.seed_verified_problems                               # the original 15 verified problems
python -m scripts.seed_verified_problems verified_problems_pack2.json  # 38 more (problem pack 2)
python -m scripts.seed_verified_problems verified_problems_pack3.json  # 30 more (problem pack 3)
# or all packs at once (the container does this on every start; existing problems are skipped):
python -m scripts.seed_verified_problems all
python -m scripts.seed_db
uvicorn main:app --reload
```

Problem packs 2 and 3 are built by `python -m scripts.build_problem_pack pack2|pack3` from `problem_bank/`:
every reference solution is run as a real stdin/stdout program and checked
against an independent brute-force solution on every test case before the
problem is written out. Seeding is idempotent (existing slugs are skipped).

### Frontend
```bash
cd frontend
npm install
npm run dev    # http://localhost:3000; /api is forwarded to the backend on :8000
```

The app calls its API at `/api` on its own origin, so the login can be an
HttpOnly cookie. On Vercel, `api/backend.js` forwards `/api/*` to the backend;
set `BACKEND_URL` (the backend's `https://` URL), `PROXY_SECRET` (same as the backend's) and
`REACT_APP_WS_URL` (the backend's `wss://` URL, for live coaching). Leave
`REACT_APP_API_URL` unset; pointing it at the backend directly makes the app
fall back to a bearer token kept in localStorage.

---

## Testing

```bash
cd backend && ruff check . && pytest               # 327 tests, no network or real database needed
cd frontend && npm run lint && npm test             # ESLint + 70 Vitest unit tests
cd frontend && npm run build && npm run test:e2e    # 57 Playwright browser tests (axe, CSP and phone-width checks), API mocked
```

The mocked API is held to the real one: `contracts/api-responses.json` lists the fields of the core responses, and both the backend tests and a frontend unit test check against it.

CI runs all of the above on every push and pull request (Dependabot keeps dependencies current), and also applies every Alembic migration to a fresh Postgres and fails if `models.py` has drifted from them.

Backend coverage includes the Judge0 client against a fake Judge0 (verdicts, polling, failure reasons), peer percentiles, company profiles, request tracing, auth and ownership on every user-data route, the atomic scoring/Elo pipeline, grading-integrity and prompt-injection defences, the live-coaching socket and its tickets, filler/pace detection in the confidence coach, Elo math, category classification, and knowledge-graph traversal and gap extraction.

---

## Future Improvements
- Streaming voice transcription.
- PostgreSQL Row-Level Security.
- WebRTC-based audio support.
- LLM observability tooling.

---

## Author

**Adhiswauran V**
- B.Tech Computer Science (AI)
- Portfolio Project

Also built:
- Real-Time Fraud Detection Engine (Go, Kafka, XGBoost, AUC 0.98)
