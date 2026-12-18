# UI upgrade: design direction (draft for approval, 2026-12-18)

Rule for the whole upgrade: **no page loses a feature, gets slower or shifts more** than in
[`baseline-2026-12-18.json`](../perf/baseline-2026-12-18.json). The visual identity (dark, quiet, monospace numbers, one
bright primary button) stays: it already reads well. The work is about speed, calm and feedback.

## 1. Speed: what makes it slow today, and the fix

| Finding (measured) | Cause | Fix | Expected effect |
|---|---|---|---|
| Every page, login included, runs 740–1,100 KB of JS before it paints | `App.jsx` imports `motion` (140 KB) for route transitions and the Lenis smooth scroll (in the 150 KB `landing-fx` chunk) for every page | Route transitions move to the browser's **View Transitions API** (same-document, Baseline since Oct 2025 [1]) with a plain fallback; app pages use native scrolling, Lenis stays on the landing film only | ~290 KB less JS on every app page; native scroll also keeps scrolling responsive |
| Login / signup / legal paint at 2.2–2.4 s on a phone | the whole SPA must boot before anything shows | **prerender** these routes and the landing hero to static HTML at build time, then hydrate | first paint without waiting for JS |
| Landing: 1.45 s longest task, 3.7 s blocking on a phone | WebGL/GSAP scenes and split-text set up in one go | start scenes only when they scroll into view, split set-up with `scheduler.yield()` (setTimeout fallback for Safari) [2][3] | no task over 50 ms after first paint |
| "Start interview" click takes ~950 ms to respond | measured in the baseline; cause to confirm with a trace | instant pressed state + optimistic next screen (React 19 `useOptimistic` / transition), heavy work after the paint | under 200 ms to visible response |
| Coding room: 3.6 s blocking on a phone | Monaco loads on the main thread with the page | show the problem and a lightweight read-only code view first; load Monaco when idle or on first focus | the problem is readable immediately |

Navigation prefetch: speculation rules only prerender multi-page sites, not SPAs [4], so the app instead prefetches
the next route's chunk on hover/focus and when the likely next step is known (setup → preflight → room).

## 2. Psychology: what the research says about practising interviews

- **Lack of feedback** is a main cause of bad technical-interview experiences [5]; feedback must be specific, timely and actionable.
- **User control is an anxiety buffer**: letting the candidate decide when feedback arrives reframed the session as collaborative rather than evaluative, and reduced interview anxiety [6].
- A **low-stakes, judgment-free** setting is what made AI mock interviews feel like useful exposure practice [7].
- **One-way feedback is the weak point** of LLM interview tools; letting the user discuss and refine an answer after feedback improved reflection [8].

What that means for the pages:
1. **Interview room**: the candidate chooses coaching *live*, *after each answer* or *off* (the live toggle exists; add the middle option). While answering, only the question, the answer and the timer are prominent; everything else recedes. A "practice round, not scored" option for the first question of a new account.
2. **Debrief**: ends on a real strength, then the single most useful next step (peak-end), then the detail. A **"discuss this feedback"** follow-up so the user can ask why and retry with guidance (dialogic feedback [8]).
3. **Everywhere**: a visible response within 100 ms to every press; AI answers stream in as they are written; progress text shows only real stages ("transcribing", "scoring"), never fake ones; one primary action per screen.
4. **Overview**: leads with what to do next; streaks have a freeze day and never guilt-trip.
5. **Onboarding (new)**: three steps (role/company/level → mic check → a 5-minute guest question), ending on the first real feedback.

## 3. How it is checked
Before/after screenshots per page; the baseline spec re-run in CI with the budgets above; the existing 50 e2e and 46
unit tests plus new ones for the unguarded paths; Lighthouse performance and accessibility ≥ 95 on a throttled phone;
smoothness measured in a headed browser trace (the headless frame metric is not reliable).

## Sources
1. web.dev, *Same-document view transitions are now Baseline Newly available* (Oct 2025): https://web.dev/blog/same-document-view-transitions-are-now-baseline-newly-available
2. Chrome for Developers, *Use scheduler.yield() to break up long tasks*: https://developer.chrome.com/blog/use-scheduler-yield
3. web.dev case study, *How Trendyol reduced INP by 50%*: https://web.dev/case-studies/trendyol-inp
4. MDN, *Speculation Rules API*: https://developer.mozilla.org/en-US/docs/Web/API/Speculation_Rules_API
5. Virginia Tech study of how programmers run mock technical interviews: https://vtechworks.lib.vt.edu/server/api/core/bitstreams/31db3c54-3def-439b-9ad2-f524f7124284/content
6. *Bridging Psychological Safety and Skill Guidance: An Adaptive Robotic Interview Coach* (arXiv 2601.10824): https://arxiv.org/html/2601.10824
7. *Virtual Interviewers, Real Results* (arXiv 2506.16542): https://arxiv.org/html/2506.16542v1
8. *Conversate: Supporting Reflective Learning in Interview Practice* (arXiv 2410.05570): https://arxiv.org/html/2410.05570v2
