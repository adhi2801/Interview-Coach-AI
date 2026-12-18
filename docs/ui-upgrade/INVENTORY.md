# UI upgrade: inventory of what exists (2026-12-18)

Everything below works today and must still work after the upgrade. Each line names the test that already guards
it, or says **unguarded**: those get a test before their page changes. Numbers are from
[`docs/perf/baseline-2026-12-18.json`](../perf/baseline-2026-12-18.json) (phone = Lighthouse mobile throttling).

| Page | Phone LCP | Phone blocking | Features that must survive | Guarded by |
|---|---|---|---|---|
| Landing `/` | 6.7 s | 3.7 s | hero + "Try your first question" demo, scroll film, feature tabs, interactive interview demo, architecture section, live counts (topics, problems), Sign in / Start free | `csp.spec` (runs under CSP), a11y; **demo flow unguarded** |
| Login / Signup / Forgot / Reset | 2.2–2.4 s | ≤0.2 s | wrong-password message, password reveal toggle, signup minimum countdown, reset link sets password and strips the token, expired/used/missing-token states | `auth.spec`, `security.spec` |
| Overview `/` | 5.4 s | 2.0 s | greeting + honest summary, rating chart (interview vs coding), "Work on next" gap list with company filter → study plan, scores by dimension, practice rhythm grid + streak, pattern insight (only when the data supports it), new-account "how it works" | `overview.spec`, unit tests in `overview` lib |
| Setup `/setup` | 3.2 s | 0.3 s | company/role/level, interviewer persona, company brief, gap-queue suggestions, preview, Start interview | `interview.spec`; **company brief loading unguarded** |
| Preflight | 3.5 s | 1.1 s | mic check with input level, skip | `interview.spec` (skip path); **mic-denied path is unit-only** |
| Interview room | 3.5 s | 1.3 s | question/context/constraints, timer per question type, speak (mic recording + transcription), hint, live coaching socket (confidence, pace, fillers, interventions), Ctrl+Enter submit, end-early dialog (Escape), rating band | `interview.spec`, `security.spec`, unit tests (socket, recorder, timer) |
| Debrief | 3.5 s | 1.4 s | five scores with feedback, "was this useful" rating, retry question, end session | `interview.spec` |
| Coding `/coding` | 2.8 s | 3.6 s | problem pane, Monaco editor in 4 languages with per-language drafts surviving reload, run (Ctrl+Enter once), submit → review + rating change, failing example links to the line, reference solution only after submit, hints, next problem | `coding.spec` |
| Knowledge graph `/study-plan` | 3.3 s | 0.6 s | lanes by prerequisite depth, touched subjects first, search + legend highlight, select → chain + inspector + "where to start" study plan | `knowledge.spec`, `topicGraph` unit tests |
| Sessions `/replay` | 3.1 s | 0.2 s | filter + sort, rating change per session, phone layout | `sessions.spec` |
| Replay `/replay/:id` | 2.6 s | 0.3 s | step through questions, how it scored, back to list | `sessions.spec` |
| Settings | 2.8 s | 0.5 s | edit name, preferences (live coaching toggle), security tab: change password, sign out everywhere with confirmation | `security.spec`, `a11y.spec` |
| About / Privacy / Terms | 2.2–3.6 s | ≤0.5 s | legal contents nav | `a11y.spec` |
| Everywhere | – | – | Ctrl/⌘+K "go to" palette, account menu, session renewal, request-id on errors, CSP, WCAG 2 A/AA, no sideways scroll at 390 px | `a11y`, `mobile`, `csp`, unit tests |

## Already there, so the plan extends it rather than adds it
- **⌘K palette** exists as navigation only (`App.jsx` `CommandPalette`). The upgrade adds plain-English commands and undo.
- **Practice grid + streak** exist on Overview (4–12 weeks). The upgrade makes it the full-year heatmap with a streak freeze.

## Found while measuring
- Every page loads 740–1,100 KB of JavaScript before it paints. The login page paints at 2.4 s on a phone with nothing on it that needs script.
- On desktop, the "Start interview" click takes about 950 ms to show the next screen (INP target: under 200 ms).
- The landing page's longest main-thread task on a phone is 1.45 s: the page cannot respond to a tap during it.
