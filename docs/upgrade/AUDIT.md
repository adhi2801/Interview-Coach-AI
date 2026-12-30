# Interview-Coach: world-class audit (2026-12-24)

Every item below is something I found in the code, the 2026-12-18 baseline screenshots or the speed measurements; none is there to pad the count. Tags: **U** = upgrade (exists, made much better), **R** = rebuild (exists, replaced with a new design or architecture), **N** = new build. Layers: FE = frontend/UI/UX, AI, BE = backend, PERF, INFRA, SEC = safety/privacy, QA = testing/a11y, COPY = wording. Status: [x] done, [~] in progress, [ ] to do.

Rule for every item: a before/after (screenshot, number or test) or it doesn't count as done.

## Counts

Counted by `docs/upgrade/count.mjs` on the branch `redesign/lit-desk` (not live yet). Ticked: built, with a test or a measurement. In progress: part of the item is missing. 63 of 295 are done and 72 are in progress: 21% done, or 34% if half credit is given for items in progress. Items differ a lot in size.

| Section | Done | In progress | To do |
|---|---|---|---|
| Done before today | 15 | 0 | 0 |
| 1. Design system | 0 | 9 | 4 |
| 2. Landing | 1 | 4 | 5 |
| 3. Auth | 2 | 1 | 5 |
| 4. Onboarding | 0 | 0 | 4 |
| 5. Overview | 2 | 1 | 6 |
| 6. Interview setup | 1 | 1 | 5 |
| 7. Preflight | 0 | 2 | 1 |
| 8. Interview room | 4 | 2 | 11 |
| 9. Debrief | 7 | 1 | 3 |
| 10. Coding room | 2 | 2 | 8 |
| 11. Knowledge graph | 1 | 1 | 3 |
| 12. Sessions and replay | 2 | 0 | 2 |
| 13. Study plan | 1 | 0 | 4 |
| 14. Settings and account | 3 | 0 | 1 |
| 15. Global | 0 | 3 | 9 |
| 16. AI core | 1 | 6 | 11 |
| 17. Backend and API | 2 | 5 | 5 |
| 18. Infra and ops | 0 | 1 | 8 |
| 19. Speed, page by page | 0 | 0 | 12 |
| 20. Accessibility, page by page | 0 | 10 | 0 |
| 21. Testing | 0 | 2 | 3 |
| 22. Wording, page by page | 0 | 8 | 0 |
| 23. Security | 9 | 0 | 3 |
| 24. Testing | 0 | 1 | 4 |
| 25. Signature features | 0 | 2 | 16 |
| 26. New technical features | 2 | 2 | 10 |
| 27. Coding room, new features | 3 | 1 | 10 |
| 28. After the user's feedback on the design | 5 | 0 | 0 |
| 29. Aptitude test | 0 | 6 | 1 |
| 30. Gaps the list still had | 0 | 1 | 6 |
| **All** | 63 | 72 | 160 |

## Done before today (kept here so the count is honest)
1. [x] **U** PERF · Landing first load: phone LCP 9.25 -> 2.77 s, landing JS 740 -> 126 KB
2. [x] **U** PERF · Signed-in pages: route chunk preload, overview phone LCP 6.56 -> 3.61 s
3. [x] **U** PERF · Fonts self-hosted + metric-matched fallback (FCP 2.78 -> 1.7 s, signup CLS 0.079 -> 0)
4. [x] **N** PERF · Per-route JS budget enforced in CI
5. [x] **U** INFRA · CI green on every job; dependency batch applied by hand, PR noise off
6. [x] **N** INFRA · Daily AI spend cap with hard cut-off
7. [x] **N** FE · Guest mode (try without an account, claim progress later)
8. [x] **N** SEC · Prompt-injection suite: 36/36 attacks caught, results in README
9. [x] **U** SEC · Model refusals give a clear message instead of "Scoring failed", no paid retry
10. [x] **N** SEC · Export my data
11. [x] **U** BE · Peer percentiles hidden until 20 peers (no fake percentiles)
12. [x] **U** FE · Interview room no longer flashes live coaching before preferences load
13. [x] **N** QA · Browser test suite (56 tests) + axe a11y checks on key pages
14. [x] **N** FE · Landing hero: interview room rising out of the field
15. [x] **U** PERF · Hero lag fixed: dot field sized to first screen (phone idle 19 -> 31 fps)

## 1. Design system (whole product)
16. [~] **R** FE · One token file (colour, type scale, spacing, radius, elevation, motion) used by every page; today each page picks raw Tailwind values
17. [~] **R** FE · One component library: Button, Input, Select, Tabs, Dialog, Toast, Tooltip, Card, Stat, ScoreBar, Badge, Skeleton, EmptyState, ErrorState
18. [ ] **N** FE · /design living style guide route showing every component and state
19. [~] **U** FE · Typography system: display/body/mono roles, tabular numbers wherever scores and ratings show
20. [~] **U** FE · Motion system: shared enter/exit, linear() spring easings, reduced-motion twin for every animation
21. [ ] **N** FE · Route changes with the View Transitions API (rating, score and title morph between pages)
22. [~] **U** FE · One icon set at fixed sizes; one focus ring style
23. [~] **U** FE · Skeletons that match the final layout on every data view (no bare spinners)
24. [~] **U** FE · One error state with plain cause + retry on every fetch
25. [~] **U** FE · Empty states with exactly one next action on every list
26. [ ] **N** FE · Toast system for background events (score ready, save failed, reconnected)
27. [~] **U** FE · Every page designed at 360 / 768 / 1280 / 1440 widths; phone today is a squeezed desktop
28. [ ] **N** COPY · Voice guide: banned phrases, tone per moment (calm in the room, direct in the debrief); applied to every string

## 2. Landing
29. [~] **U** PERF · Desktop scroll cost with the hero: verify on PageSpeed Insights / real device, fix if above pre-hero main
30. [ ] **N** FE · Voice-reactive dot field (opt-in mic): the field answers when you speak
31. [ ] **U** FE · Polish pass: cursor light, count-up stats, scroll-film transitions
32. [~] **U** FE · Phone version of the scroll film and hero stage designed for phone, not shrunk
33. [x] **N** FE · Answer one real question from the hero without signing up (inline guest flow)
34. [~] **N** FE · Proof that is real: a sample debrief, measured grader accuracy (once measured), source link
35. [ ] **U** FE · Stats show their source on hover
36. [~] **U** COPY · Every landing string rewritten: specific, no slogans
37. [ ] **U** BE · SEO: per-page meta, generated OG images, structured data, sitemap
38. [ ] **U** PERF · Lighthouse mobile >= 95 on landing, measured on PSI against the live deploy

## 3. Auth (login, signup, forgot, reset)
39. [x] **U** FE · Auth pages carry the landing's visual layer instead of a plain form
40. [ ] **N** BE · Sign in with Google and GitHub
41. [ ] **N** BE · Passkeys (WebAuthn)
42. [~] **U** FE · Inline validation, caps-lock warning, password strength
43. [ ] **U** BE · Email verification with resend, rate-limited
44. [x] **U** SEC · Login throttling with backoff (verify and test what exists)
45. [ ] **U** FE · Guest-to-account prompt at the peak moment (right after the first debrief), not at the start
46. [ ] **U** COPY · Auth and email copy rewritten

## 4. Onboarding (does not exist)
47. [ ] **N** FE · 3 steps: role, company, level -> mic check -> 5-minute first interview
48. [ ] **N** BE · Store target role, company and interview date; every page defaults from them
49. [ ] **N** FE · Interview-date countdown that paces the plan
50. [ ] **N** FE · Optional resume + job-description upload feeding tailored interviews

## 5. Overview
51. [~] **R** FE · Rebuilt around "what do I do today": one session card, resume anything unfinished
52. [ ] **U** FE · Rating chart: range switch, session markers, hover opens that session
53. [ ] **N** FE · Progress radar by dimension against the target level band
54. [ ] **N** FE · 53-week practice heatmap with streak freeze (replaces the 6-row rhythm grid)
55. [x] **U** FE · Each gap in "Work on next" opens a 5-minute drill (from its study plan)
56. [ ] **U** AI · "Pattern in your results" claims only patterns that pass a sample-size and CI gate
57. [ ] **N** FE · Readiness per target company, with why
58. [ ] **N** FE · Daily review cards (spaced repetition from your own mistakes), retention measured
59. [x] **U** FE · New-account overview designed (today mostly empty)

## 6. Interview setup
60. [~] **U** FE · One screen, defaults from onboarding, one primary action
61. [ ] **N** FE · Paste a job description -> interview tailored to it
62. [ ] **N** FE · Interview type and length: behavioral / system design / coding / full loop; 15, 30, 45 min
63. [ ] **U** FE · Interviewer persona with a spoken preview line
64. [x] **U** FE · "Preview the first question" inline instead of a separate trip
65. [ ] **U** AI · Company profiles show sources and last-updated date; no unsourced claims
66. [ ] **N** AI · Any company: profile generated, cached and reviewed

## 7. Preflight
67. [~] **U** FE · Mic check with live level meter and playback
68. [~] **U** FE · Network check reported in plain words
69. [ ] **U** FE · Skipped for users who passed in the last 7 days

## 8. Interview room (rebuild)
70. [ ] **R** FE · A conversation, not one big text box: interviewer turns and your turns as a live transcript
71. [ ] **N** FE · Interviewer presence: voice orb that moves with its speech, persona name
72. [ ] **N** AI · Voice interviewer: streamed speech for questions and follow-ups, < 800 ms per turn, measured per stage
73. [ ] **N** AI · Streaming speech-to-text with live captions, semantic end of turn, barge-in
74. [ ] **N** AI · Agentic follow-ups: the interviewer probes weak spots (2-3 per question), evaluated on a fixed answer set
75. [~] **N** FE · You can ask clarifying questions and the interviewer answers in character (Google expects them)
76. [ ] **N** FE · Diagram pad for system design, sent to the grader as structure
77. [x] **U** FE · "The ask" at the top and always visible (today bottom-left)
78. [x] **U** FE · Live coaching shows only measured values; no rows of dashes; calmer layout
79. [ ] **U** FE · Coaching modes: live / after each answer / off
80. [ ] **U** FE · Per-question time budget with a gentle pacing cue
81. [ ] **U** FE · Hint ladder (3 levels, cost shown) instead of one hint button
82. [x] **U** FE · Draft autosaved; refresh resumes exactly where you were
83. [ ] **U** FE · Phone room designed for one-hand use
84. [~] **U** FE · End-early saves what was answered and says what will be scored
85. [x] **U** BE · Coaching socket reconnects with backoff and resyncs state
86. [ ] **U** PERF · Typing stays < 50 ms per key with coaching on (INP measured)

## 9. Debrief (rebuild)
87. [x] **R** FE · Rebuilt on peak-end: ends on your strongest moment and one next step
88. [x] **N** AI · Your answer annotated inline: highlighted spans for what landed and what was missing
89. [x] **N** AI · "What a 9/10 covers" checklist with ticks for what you covered
90. [ ] **N** AI · Model answer outline at your level, unlocked after your attempt
91. [~] **U** AI · Each dimension cites your words and gives one fix; never one-word feedback ("Solid.", "Good.")
92. [x] **U** FE · Score explained against your level band and what moved your rating
93. [x] **N** FE · Retry compared with the first attempt, change shown per dimension
94. [x] **N** FE · End-of-session summary across all questions
95. [ ] **N** BE · Shareable debrief link and PDF export
96. [ ] **U** FE · "Useful feedback?" asks why and feeds the grader-eval set
97. [x] **U** FE · "What to study" items open drills (in a new tab, so the interview stays open)

## 10. Coding room
98. [ ] **U** FE · Problem statement: constraints, several examples, follow-up variants
99. [x] **U** FE · Editor settings: text size, wrapping, Vim keys, high contrast; theme matched to the app (no Emacs keys)
100. [~] **U** FE · Test panel: custom input, expected-vs-actual diff, runtime and memory
101. [ ] **N** AI · Complexity of your code vs the optimal, explained
102. [ ] **N** AI · Code review tab: naming, edge cases, readability with line links
103. [ ] **U** AI · Socratic hints point to lines in your code
104. [ ] **N** FE · Talk-aloud mode: spoken explanation is graded too
105. [~] **N** FE · Problem browser: topic, company, difficulty, solved status (no company filter: the tags have no source)
106. [x] **U** BE · Judge0: queue, timeouts and a fallback runner; outages shown honestly (Python runs in our own sandbox first, JavaScript falls back to it; C++ and Java have no fallback and say so. 31 Dec: our Judge0 key still answers "not subscribed")
107. [ ] **U** BE · Every problem has verified hidden tests; difficulty calibrated from solve rates
108. [ ] **U** FE · Phone coding room designed (read and plan; editing on desktop)
109. [ ] **U** PERF · Editor loads behind a skeleton, never blocks the page

## 11. Knowledge graph
110. [x] **U** FE · Dependency lines drawn on hover and select (today a grid of dots)
111. [ ] **U** FE · Topic page: what it is, why it matters for your company, your evidence, a drill
112. [~] **N** AI · 5-minute topic drills, generated and graded (built and tested; no live model has written one yet)
113. [ ] **U** AI · Each gap shows how sure we are (number and recency of answers)
114. [ ] **U** FE · Phone layout for the graph

## 12. Sessions and replay
115. [x] **U** FE · Sessions list: search, filters, sort
116. [ ] **U** FE · Replay: scrubbable timeline with transcript and scores
117. [ ] **N** FE · Two sessions side by side
118. [x] **U** FE · Deep link to any question in a replay

## 13. Study plan
119. [ ] **R** FE · Rebuilt as a calendar plan counting down to the interview date
120. [ ] **U** AI · Plan built from gaps with time estimates, refreshed weekly
121. [ ] **N** BE · Undo for any AI change to the plan
122. [ ] **N** BE · Calendar (.ics) export of study and mock blocks
123. [x] **U** FE · Plan browser redesigned

## 14. Settings and account
124. [x] **U** FE · Settings: sections, instant save with confirmation
125. [x] **U** BE · Delete account end to end (export offered first), tested
126. [ ] **N** BE · Opt-in weekly progress email and practice reminders
127. [x] **U** FE · Data page shows what is stored and for how long

## 15. Global
128. [~] **U** FE · Ctrl+K search becomes a command palette with plain-English commands ("start a Meta system design interview")
129. [ ] **N** FE · Keyboard shortcut sheet (?)
130. [ ] **U** FE · 404 and error pages designed
131. [ ] **N** FE · Offline / bad-network banner; answers queued, never lost
132. [ ] **N** FE · Installable app (PWA) with icon
133. [ ] **U** FE · Phone navigation: bottom tab bar
134. [ ] **N** FE · Full loop mode: 3 rounds back to back, hiring-committee style verdict
135. [ ] **N** FE · Story bank: your STAR stories saved and mapped to each company's values
136. [ ] **N** FE · Interview-day warm-up: 10 minutes, easy to hard
137. [~] **U** COPY · About page rewritten with how it is built and measured
138. [~] **U** COPY · Privacy and terms updated for voice data, AI providers, retention
139. [ ] **N** FE · Public "how the grader is measured" page

## 16. AI core
140. [~] **R** AI · LLM layer rebuilt (today a 43-line helper): streaming, retries with jitter, per-call timeouts, structured output, cost tag per feature, tracing
141. [~] **U** AI · Default model claude-sonnet-4-6 -> current Claude 5 family, grader eval before/after
142. [~] **N** AI · Model routing: small model for hints and classification, large for grading; quality and cost measured
143. [~] **N** AI · Prompt caching on rubrics and system prompts (cost and latency measured)
144. [~] **R** AI · Scoring rebuilt: binary rubric items per question type (STAR, system design checklist), dimension scores derived from them, not one holistic 0-10 guess
145. [ ] **N** AI · Level anchors: example answers per band (L3/L4/L5) so a 7 means the same thing every time
146. [ ] **N** AI · Test-retest: same answer graded 5 times, spread reported, CI gate
147. [~] **U** AI · Grader accuracy: kappa vs 2 humans with bootstrap CI (tooling built; needs 60 labelled answers)
148. [ ] **N** AI · CI gate: a grader change that lowers agreement fails the build
149. [ ] **U** AI · Length-bias check: longer answers must not score higher for being longer
150. [ ] **N** AI · Every feedback claim must quote the answer (hallucination guard, tested)
151. [ ] **R** AI · RAG rebuilt: pgvector instead of JSON rows with cosine in Python; hybrid keyword + vector search; reranking
152. [ ] **N** AI · Retrieval over job description, rubrics and company sources
153. [x] **U** AI · Question generation: no repeats from your history, topic coverage tracked
154. [ ] **R** AI · Adaptive difficulty rebuilt: rating per topic and dimension with uncertainty (Glicko-2), not one global number
155. [ ] **U** AI · Delivery feedback from the transcript: pace, fillers, pauses, hedging, calibrated on real speech
156. [ ] **U** SEC · Injection suite: 50 benign answers (today 5, false-alarm CI 0-43%)
157. [ ] **N** AI · Grader quality dashboard over time

## 17. Backend and API
158. [ ] **U** BE · OpenAPI schema with a generated, typed frontend client
159. [ ] **U** BE · Every endpoint validated with clear error bodies (schema audit)
160. [~] **N** BE · Background job queue for scoring, plans and email (off the request thread) (scoring done; plans and email not)
161. [~] **N** BE · Server-sent events for scoring progress (real stages only)
162. [x] **U** BE · Per-user and per-IP rate limits on AI endpoints
163. [~] **U** BE · Database: indexes, N+1 audit, connection pooling
164. [ ] **U** BE · Speech-to-text: streaming provider option with faster-whisper fallback, latency measured
165. [~] **U** BE · Health and readiness checks that test each dependency
166. [ ] **U** BE · One request id from browser to database in every log line
167. [ ] **U** BE · Email: templates, SPF/DKIM, bounce handling
168. [~] **U** SEC · Refresh-token rotation and session revoke (verify and test)
169. [x] **U** BE · Repo hygiene: local db, debug audio, chroma_db and replay JSON files out of the backend folder

## 18. Infra and ops
170. [ ] **R** INFRA · Hosted backend back up (Railway service is gone), always on, health-checked, zero-downtime deploys
171. [ ] **N** INFRA · Staging + preview deploy per branch
172. [~] **N** INFRA · Tracing (OpenTelemetry) + cost and p95 dashboard per AI feature
173. [ ] **N** INFRA · Alerts: error rate, p95, daily AI spend
174. [ ] **N** INFRA · k6 load test with published numbers
175. [ ] **U** INFRA · Postgres backups with a tested restore
176. [ ] **U** INFRA · Sentry releases, source maps, performance
177. [ ] **N** INFRA · Uptime monitor + status line in the app
178. [ ] **U** INFRA · Docker image size and cold start cut, measured

## 19. Speed, page by page (phone: LCP < 2.5 s, INP < 200 ms, CLS < 0.1)
179. [ ] **U** PERF · Auth pages
180. [ ] **U** PERF · Overview
181. [ ] **U** PERF · Setup
182. [ ] **U** PERF · Interview room
183. [ ] **U** PERF · Debrief
184. [ ] **U** PERF · Coding room
185. [ ] **U** PERF · Knowledge graph
186. [ ] **U** PERF · Sessions and replay
187. [ ] **U** PERF · Study plan
188. [ ] **U** PERF · Settings
189. [ ] **U** PERF · Prefetch on hover/intent (speculation rules)
190. [ ] **N** PERF · Full no-slowdown gate in CI: every metric vs baseline

## 20. Accessibility, page by page (axe clean + keyboard-only + screen reader pass)
191. [~] **U** QA · Landing
192. [~] **U** QA · Auth
193. [~] **U** QA · Overview
194. [~] **U** QA · Setup and preflight
195. [~] **U** QA · Interview room
196. [~] **U** QA · Debrief
197. [~] **U** QA · Coding room
198. [~] **U** QA · Knowledge graph
199. [~] **U** QA · Sessions, plan, settings
200. [~] **U** QA · Charts readable without colour; contrast AA

## 21. Testing
201. [~] **U** QA · Browser tests stable under parallel load (today they time out when the machine is busy)
202. [ ] **N** QA · Screenshot regression on every page in CI
203. [~] **N** QA · Backend contract tests against the OpenAPI schema
204. [ ] **N** QA · AI regression set (golden answers) run in CI with cached responses
205. [ ] **U** QA · Backend coverage target with the gaps listed

## 22. Wording, page by page
206. [~] **U** COPY · Overview
207. [~] **U** COPY · Setup and preflight
208. [~] **U** COPY · Interview room
209. [~] **U** COPY · Debrief
210. [~] **U** COPY · Coding room
211. [~] **U** COPY · Knowledge graph
212. [~] **U** COPY · Sessions, plan, settings
213. [~] **U** COPY · Errors and empty states

## 23. Security (added 2026-12-24)
- [x] N SEC Threat model per surface (auth, AI grading, code runner, voice socket, data export) in docs/security/
- [x] N SEC Authorization tests: every endpoint checked for one user reading or changing another user's data (IDOR)
- [ ] N SEC Static analysis in CI: bandit + semgrep (Python), eslint security rules (frontend); build fails on high findings
- [x] N SEC Dependency audit in CI: pip-audit and npm audit, fail on known high/critical CVEs
- [x] N SEC Secret scanning in CI (gitleaks) and on the full git history once
- [x] U SEC Security headers verified by test: CSP (exists), HSTS, frame-ancestors, referrer, permissions policy
- [x] U SEC Session cookies: HttpOnly, Secure, SameSite checked by test; CSRF protection on state-changing calls
- [x] U SEC Upload and audio limits: size, type and duration caps on the voice socket and any upload
- [ ] U SEC Code runner isolation reviewed: no network, time and memory caps, output size cap, tested
- [x] N SEC Abuse limits: per-account and per-IP caps on guest creation and AI calls, tested
- [x] U SEC PII in logs: emails, answers and tokens redacted from every log line, tested
- [ ] N SEC Fuzz tests on every request schema (hypothesis/schemathesis against the OpenAPI spec)

## 24. Testing (added 2026-12-24)
- [ ] N QA Property-based tests for scoring, ELO and budget maths (hypothesis)
- [ ] N QA Mutation testing on the scoring and auth modules (mutmut), score tracked
- [ ] N QA Load test in CI on staging (k6), p95 budget enforced
- [~] N QA Accessibility regression in CI on every page (axe), not only key pages
- [ ] N QA Lighthouse CI on every page with budgets

## 25. Signature features (approved by the user 2026-12-24)
Build first: 1, 10, the voice interviewer (72) and grader vs human scores (147).
1. [~] **N** AI · Interviewed on your own code: paste a GitHub repo, get questions about your own decisions
2. [ ] **N** AI · Live outage round: logs and graphs of a failing system that change as you act
3. [ ] **N** AI · Requirements change halfway through a design, and the design has to survive
4. [ ] **N** AI · Code review round: find the faults in someone else's change
5. [ ] **N** AI · Work-with-AI round: an AI helper is allowed, checking its output is what is judged
6. [ ] **N** AI · Recruiter call and salary negotiation practice
7. [ ] **N** AI · The interviewer remembers earlier sessions and returns to weak spots
8. [ ] **N** FE · The interviewer's private notes, moment by moment, after the interview
9. [ ] **N** AI · A panel of three graders with different priorities, disagreements shown
10. [ ] **N** FE · Rewind and retry: answer again from the moment it went wrong
11. [ ] **N** AI · Your answer tightened: the same ideas in your words, half the length
12. [ ] **N** AI · Challenge a score: argue the case, get a re-grade with reasons
13. [ ] **N** AI · Scores shown with a measured range, not a bare number
14. [ ] **N** QA · Learning outcome: do scores rise on questions the person has not seen
15. [ ] **N** QA · Fairness: same answer, different name or non-native English, same score
16. [ ] **N** BE · Every score stores its prompt and model version; prompts can be rolled back
17. [ ] **N** BE · A second AI provider takes over when the first is down
18. [~] **N** INFRA · Real cost per interview, measured and published

## 26. New technical features (added 2026-12-24 at the user's request)
1. [ ] **N** AI · Interviewer as an agent with tools and saved state: a crash or refresh resumes mid-interview
2. [~] **N** AI · Code index for own-code interviews: parse the repo, so questions cite real files and lines (patterns per language, not tree-sitter)
3. [ ] **N** AI · Question difficulty learned from answers (item response theory), not set by hand
4. [ ] **N** AI · Knowledge tracing: estimated chance of knowing each topic, with forgetting over time
5. [ ] **N** AI · New grader runs silently beside the old one on real answers before it replaces it
6. [ ] **N** AI · Answers the grader is least sure about go first to human review
7. [ ] **N** AI · Speech-to-text in the browser (WebGPU) option: audio never leaves the device
8. [~] **N** BE · Own code-running sandbox, replacing the rented Judge0; isolation tested by attack (done for Python, 904 of 904 tests; JavaScript as a fallback; C++ and Java still rented)
9. [ ] **N** BE · Sessions stored as an event log: any interview replays exactly
10. [x] **N** BE · Retry-safe requests (idempotency keys): a double click or retry never scores or charges twice
11. [x] **N** BE · Circuit breakers, with a failure test that switches off AI, Redis and the code runner in turn
12. [ ] **N** BE · Feature flags with gradual rollout and instant switch-off
13. [ ] **N** BE · MCP server: practise from Claude or a code editor
14. [ ] **N** INFRA · Published reliability targets (uptime, p95) with error budgets

## 27. Coding room, new features (added 2026-12-24 at the user's request)
1. [ ] **N** AI · Live coding interviewer: watches the code change, asks why, reacts to the approach
2. [~] **N** FE · Step through your code: variables, arrays, trees and pointers drawn at each step (Python only; built and proven on all 68 problems 2026-12-30, not yet compared by hand with Python Tutor)
3. [x] **N** AI · Finds the smallest input that breaks your code, by testing it against the verified solution (Python, in the browser: 100 small inputs for almost every problem, 8,026 in all, each answer agreed by two different programs)
4. [x] **N** BE · Measured growth: run at rising input sizes and plot time against size (Python; 78 of the 83 problems have inputs that grow)
5. [x] **N** FE · Coding replay: scrub through how the solution was written, with pauses and failed runs marked
6. [ ] **N** AI · Plan first: explain the approach and edge cases before the editor unlocks (optional mode)
7. [ ] **N** AI · Follow-up twists after a pass: less memory, streaming input, a million times more data
8. [ ] **N** BE · Debugging round: a small multi-file project with failing tests to fix
9. [ ] **N** BE · Build-a-feature round: extend an existing codebase over staged requirements
10. [ ] **N** BE · SQL round on a real database, with the query plan shown
11. [ ] **N** BE · Concurrency round: races and deadlocks found by repeated runs
12. [ ] **N** BE · Machine-learning coding round: k-means, attention, metrics from scratch
13. [ ] **N** AI · You write the tests: scored by how many planted bugs they catch
14. [ ] **N** FE · Pattern trainer: name the technique before coding; missed patterns come back later

## 28. After the user's feedback on the design (2026-12-24)
Bar for every item here and every page: beside the version on `main` before it, it must look and work clearly better. New colours or fonts alone do not count.
1. [x] **R** FE · Logo: new mark, one `Logo` on every page, favicon, app icons, installed-app name, link-share image, motion, a line in the email, icon test
2. [x] **R** FE · Landing, coding demo: the visitor runs real code
3. [x] **R** FE · Landing, interviewer demo: the visitor answers and is pushed back on
4. [x] **R** FE · Landing, voice demo: the visitor speaks and sees their own pace and fillers
5. [x] **R** FE · Landing, main demo: driven by the visitor, result kept on signup

## 29. Aptitude test (added 2026-12-30 at the user's request)
Many companies screen with one before any interview. Research and limits: docs/upgrade/APTITUDE_RESEARCH.md.
1. [~] **N** BE · Numerical, logical and pseudocode questions made by code, which also computes every answer and proves only one option is right
2. [~] **N** BE · Difficulty moves with each answer
3. [~] **N** FE · Timed test: one question at a time, a clock, resumes after a refresh
4. [~] **N** FE · Practice mode: the worked steps after every question
5. [~] **N** BE · Wrong options come from named mistakes, and the result says which ones you make
6. [~] **N** FE · Result page: by topic, accuracy and pace, one next step; no percentile without a comparison group
7. [ ] **N** AI · Verbal section, written and checked by people before it is shown

## 30. Gaps the list still had (added 2026-12-30 at the user's request)
1. [ ] **N** FE · Full hiring run: aptitude, pseudocode, coding and interview in one sitting, with one result (phases 2 and 5)
2. [~] **N** FE · "How sure are you?" before an aptitude answer; the result shows where sure and right part ways (phase 2)
3. [ ] **N** AI · CS fundamentals round: operating systems, databases, networks, object-oriented design (phase 5)
4. [ ] **N** AI · Resume defence: each line of the resume is questioned (phase 3)
5. [ ] **N** AI · Spoken communication round (phase 4)
6. [ ] **N** FE · Log of real interviews: what was asked becomes practice (phase 7)
7. [ ] **N** BE · A friend or mentor scores an answer by private link; with consent those scores also check the grader (phase 6)

Left out on purpose: help during a live interview, reading emotion from a face, public leaderboards.

## The bar for all nine phases (2026-12-30, after the user called the quality too low)
An item that misses one of these stays [~], whatever has been built.
1. Compared with the best real alternative, and better in a way that can be pointed at.
2. Variety is measured. Generated content has a test that fails when it runs dry, and nobody sees the same item twice while new ones are left.
3. Answers and scores are proven a second, independent way.
4. Used by hand on desktop and phone, with before and after screenshots.
5. Fast and accessible, and no page worse than it was.

## Order of work (fixed 2026-12-30)
1. Coding room: sections 10 and 27
2. Aptitude test: section 29
3. Onboarding, setup and sign-in: sections 3, 4, 6 and 7
4. Voice interviewer: section 8
5. Special rounds: section 25, and the rounds in 27
6. Grader you can trust: section 16, and the measuring items in 25 and 26
7. Progress and study: sections 5, 11, 12 and 13
8. Quality everywhere: sections 1, 15, 19 to 24
9. Launch: section 18, before/after screenshots for the user, main, Railway last
