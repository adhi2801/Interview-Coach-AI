# Interview-Coach threat model

Scope: the FastAPI backend in `backend/`, the Vercel proxy in `frontend/api/backend.js`, and the services they call.
Written 2026-12-24 against branch `sec/hardening`. Each risk names the control and the test that proves it.

## Assets

| Asset | Where it lives | Why it matters |
|---|---|---|
| Account credentials | `users.hashed_password` (bcrypt) | Account takeover |
| Session tokens (JWT, HS256, 24 h) | `ic_session` HttpOnly cookie, or bearer header | Act as the user until expiry or revocation |
| `JWT_SECRET_KEY` | env on Railway | Forge any token, any user |
| Interview answers, transcripts, coaching moments | `answers`, `replay_manifests.events` | Personal, career-sensitive text |
| Coding submissions | `coding_submissions.code` | User work |
| Email addresses | `users.email` | PII; enumeration enables phishing and stuffing |
| Password-reset tokens | email link fragment, 30 min | Account takeover |
| Anthropic key + daily AI budget | env; `ai_budget.py` counter | Direct money; denial of the AI features for everyone |
| Judge0 (RapidAPI) key + quota | env | Money, quota exhaustion |
| `PROXY_SECRET` | env on Vercel and Railway | Lets a caller choose the IP the rate limits see |
| Hidden test cases, reference solutions | `coding_test_cases`, `coding_problems` | Integrity of the coding track |

## Entry points

All routes are in `backend/api/routes/`. "Owner" = the route must only touch rows whose `user_id` is the caller.

| Area | Routes | Auth | Notes |
|---|---|---|---|
| Auth | `POST /auth/signup`, `/auth/login`, `/auth/guest`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/logout` | none | Throttled; create sessions |
| Auth | `POST /auth/claim`, `/auth/refresh`, `/auth/change-password`, `/auth/logout-all` | user | |
| Interview | `POST /session/preview`, `/session/start`, `/answer/submit` | user | Paid AI calls |
| Interview | `GET /answer/status/{job_id}`, `POST /feedback/rate` | owner | |
| Replay | `GET /replay/{id}`, `POST /replay/{id}/end`, `GET /replays` | owner | |
| Coaching | `POST /ws/coaching/{id}/ticket` (owner); `WS /ws/coaching/{id}?ticket=` | 60 s ticket bound to user + session | Audio goes to Cloudflare Workers AI, or to a local Whisper; never stored |
| Coding | `POST /coding/run`, `/coding/submit`, `/coding/hint` | user | Our own sandbox, Judge0, paid AI calls |
| Coding | `GET /coding/problems`, `/coding/problems/{slug}`, `/coding/next` | optional | Hidden cases never returned |
| Coding | `GET /coding/problems/{slug}/solution`, `/coding/submissions` | owner | |
| User | `GET /user/sessions`, `/user/activity`, `/user/skill-radar`, `/user/gap-queue`, `/user/skill-matrix`, `/user/profile-summary`, `/user/me/export`; `PATCH /user/profile`, `/user/preferences`; `DELETE /user/me` | owner | Export returns everything about the user |
| Catalogue | `GET /`, `/health`, `/companies`, `/roles/elo-bands`, `/topics`, `/study-plan/{topic}`, `/topics/status` (optional user), `/companies/{c}/profile` (paid for unknown names, needs user) | public | |

## Trust boundaries

1. Browser to Vercel proxy (`/api/*`, same origin as the app). The cookie lives on the app's origin; the proxy forwards Origin and the cookie.
2. Vercel proxy to Railway backend. The proxy adds `x-client-ip` + `x-proxy-secret`; the backend trusts the IP only with the secret. Direct callers (scripts, old builds) reach Railway with a bearer token.
3. Railway edge to uvicorn. TLS ends at Railway; `X-Forwarded-Proto` and `X-Real-IP` come from Railway's proxy (assumed not caller-controllable there).
4. Backend to candidates' code. Python (and JavaScript when Judge0 is down) runs on our own server as WebAssembly in wasmtime, in a process of its own with an empty environment, read-only access to the standard library and its own file, and caps on memory, output and time. `tests/test_sandbox.py` attacks it. What is left: a bug in wasmtime itself would put a program in the API's container; its version is pinned and scanned in CI.
5. Backend to Anthropic, Judge0, SMTP, Redis, Postgres. Answers, code and problem text are sent to Anthropic and Judge0; they are untrusted input to those prompts (see the injection suite).
6. Guest accounts: anyone can mint one, so "authenticated" does not mean "known person". Every per-account limit must also hold per IP.

## Top risks, ranked

| # | Risk | Likelihood x impact | Control | Proof |
|---|---|---|---|---|
| 1 | IDOR: user B reads or changes user A's sessions, answers, jobs, replays, submissions, export | High x High | Every query filters on the caller's `user_id`; uniform 404 | `tests/test_authz.py` (every route classified; a new route fails the suite until it is) |
| 2 | Bill and quota abuse: scripted guests or one account looping AI / Judge0 routes | High x High | Per-IP and per-account rate limits (Redis-backed, in-memory fallback), guest caps per hour and per day, per-account daily token budget on every AI route, app-wide daily USD cap | `tests/test_abuse_limits.py` |
| 3 | Credential stuffing / brute force on one account from many IPs | Medium x High | Per-IP limit plus per-account failure backoff (lockout grows 30 s to 15 min), same reply for unknown emails | `tests/test_auth_hardening.py` |
| 4 | Stolen session token stays useful | Medium x High | 24 h expiry, `token_version` revocation (logout-all, password change, reset), per-token revocation on logout, HttpOnly + Secure + SameSite=Lax cookie | `tests/test_auth_hardening.py`, `tests/test_api.py` |
| 5 | CSRF / login CSRF on the cookie session | Medium x Medium | SameSite=Lax, Origin check on every cookie-authenticated write, and on every auth route that sets or clears the cookie | `tests/test_auth_hardening.py` |
| 6 | Resource exhaustion: huge bodies, huge or rapid socket messages, endless sockets | Medium x Medium | 1 MiB request body cap, schema max lengths, socket message size, rate and duration caps | `tests/test_input_limits.py` |
| 7 | PII or secrets in logs (emails, answers, code, tokens, keys, reset links, socket tickets in access logs) | Medium x Medium | structlog redaction processor + stdlib logging filter | `tests/test_log_redaction.py` |
| 8 | Password-reset token replay or long life | Low x High | Signed token bound to a fingerprint of the current hash (single use), 30 min expiry | `tests/test_api.py`, `tests/test_auth_hardening.py` |
| 9 | Clickjacking / MIME sniffing / referrer leaks / caching of personal JSON | Low x Medium | Security headers on every response, `Cache-Control: no-store` on authenticated responses, HSTS over HTTPS | `tests/test_security_headers.py` |
| 10 | Vulnerable dependencies, leaked secrets in git, unsafe code patterns | Medium x Medium | CI: ruff `S` rules, pip-audit, npm audit (high), gitleaks | `.github/workflows/ci.yml` |
| 11 | Prompt injection through answers or code | High x Low-Medium | Scoring prompt isolation + 36-attack suite; grading against the server-recorded question | `tests/test_injection_suite.py`, `tests/test_api.py` |

## Accepted or open

- Signup returns 409 for a taken email, which reveals that the email is registered. Accepted: login and forgot-password do not leak, signup is limited per IP, and a generic signup reply needs an email-verification flow that does not exist yet.
- `/auth/refresh` does not revoke the token it renews: several tabs share one cookie and renew at once, so revoking the old token would log tabs out. The old token still dies at its own 24 h expiry and on logout / logout-all.
- `/coding/hint` takes the problem text from the client, so it is a capped (10k chars) general prompt. It is rate limited and charged to the per-account token budget; moving it to a server-side problem id needs a frontend change.
- `X-Real-IP` is trusted when present. That is correct behind Railway's edge; a deployment without such a proxy must not expose uvicorn directly.
