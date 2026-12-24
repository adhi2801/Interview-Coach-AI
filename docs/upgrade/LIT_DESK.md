# The lit desk: design system and page plan (2026-12-24)

Replaces the "dark, quiet, one accent" direction in `docs/ui-upgrade/DESIGN_DIRECTION.md`. The gates in that file still
hold: no page loses a feature, gets slower or shifts more, and each page is shown before/after before it reaches main.

## The problem
All 18 screens were one screen: a near-black frame, a blue glow, a heading top left, 12-14 px grey text. Changing the type
on it reads as "only the font changed".

## What the evidence says, and how strong it is

| Finding | Strength | What we do |
|---|---|---|
| Dark text on a light background is proofread better than the reverse, at any age [1]; preference varies by person [2] | Good for reading; individual exceptions | Long reading (your answer, feedback, study notes, legal) is on paper. The room around it stays dark |
| Visual complexity and familiarity shape appeal within 50 ms; complexity matters more than colour [3][4] | Good | One dominant object per screen. Fewer boxes and rules, more size difference |
| More saturated, brighter colour raises arousal; saturated bright colours are rated most pleasant [5] | One study, N = 62 | Rich violet for landing and debrief; calmer, darker room while someone is answering |
| "Red harms test performance" | Weak: a 2020 meta-analysis found no evidence once publication bias was corrected [6] | Red is safe as the grader's pen. The pen never appears while answering, only after |
| Material split across places costs learners effort; integrated layouts help, with exceptions [7] | Good, mixed at the edges | Notes sit beside the words they are about |
| Comments tied to the task help more than a bare grade [8] | Good, debated in detail | The score is small beside the marked answer, never alone |
| 45-75 characters a line suits most reading [9] | Good | Reading text is capped at 66 characters |
| 57% of viewing time is above the fold, 74% in the first two screens [10] | Good | The landing shows a marked answer in the first screen |
| No single font is fastest for everyone [11] | Good | Type is chosen for character and legibility; no speed claims |

Unsupported and not used: "whitespace raises comprehension 20%" (no traceable study).

## Materials
- **Room** `#2a1f63` to `#120d31`: everything around the work. **Paper** `#f4f5fb`, ink `#1b1938`: anything read closely.
- **Red pen** `#cf1f3c`: the grader. **Highlighter** `#ffe14d`: "back this up", and your current value. Used for nothing else.
- **Bricolage Grotesque** headlines, **Inter** interface, **Newsreader** your words on paper, **Gochi Hand** only what the grader wrote.
- Interface text is 14 px or more; body 16 px or more.

## Pages
| Page | Dominant object | Status |
|---|---|---|
| Debrief | Your answer as a marked exam script | Built on `redesign/lit-desk` |
| Landing hero | A marked script beside the headline, first screen | Built |
| Landing film | One answer in six chapters: the voice as a field of light, the real marked sheet, the gap in the graph, the rating | Built |
| Landing, features | Knowledge graph tab: pick a missed topic, the real graph draws what to study first | Built |
| Landing, below the hero | Film on a violet stage, manifesto and proof on paper, demo marked on paper, folder tabs, prompt cards | Built |
| Interview room | A blank sheet you write on; question in large type above it, clock and coaching at the edge | Built |
| Overview | The one next step on paper, the rating line beside it | Built |
| Setup | Choices on the left; the interview card fills in as you choose | Built |
| Sessions, replay | Past sessions on a sheet; replay opens the marked script | Built |
| Knowledge graph | The map itself, full width; gaps in highlighter | Built |
| Coding room | Problem on paper, editor and results dark | Built |
| Study plan, auth, settings, about, legal | Paper sheets in the same room | Built |

## Where the marks come from
`backend/engines/marking.py` makes its own call after the score is final, so it cannot move the grader's numbers and the
prompt `grader_eval` measures is unchanged. It returns quotes; any quote that is not in the answer word for word is
dropped. It runs beside the gap analysis and is given at most 4 more seconds; late or failed means a plain sheet.
Cost: one more small call per answer. Tried on five sample answers (claude-sonnet-4-6): every quote landed, 2.4-4.1 s and about $0.004 each. That is a
trial, not a measurement of quality.

## Claims check (2026-12-24)
Every product claim on the landing page was checked against the code. Corrected because the code did not support them:

| Said | Fact | Now says |
|---|---|---|
| "Marked against the L5 rubric", met/missed ticks | The grader has fixed dimensions, no level rubric | What to study, in real prerequisite order |
| Pace and fillers tracked "while you speak", "live transcript" | A recording is sent and transcribed after you stop | Says so; the demo plays it in that order |
| "Hesitation" detection | It was the filler-word count again | Removed |
| Every score has a sentence on why | Three of the five do | "The grader's written reasons" |
| Next question "aimed at your weakest point" | 7 or more gets a harder follow-up on the same problem | Says exactly that |
| Demo rating +17 | `update_elo()` gives +4 for that score | +4 |
| "Marked the way a panel would" | Agreement with people is not measured | "Scored and marked by AI" |
| Company questions "run harder (1.3x)" | Nothing reads that number when choosing a question | "We rate this loop harder than average" |
| Voice turned into text "as you speak" (Settings) | After recording | Says so |

Added: "not affiliated" line in the footer, and "our own profile" on setup. 36/36 now says it is our own test and what is
not measured yet. Rule: no claim goes on a page without a line of code or a report behind it.

## Logo (2026-12-24)
The loop a grader draws round a sentence, left open as a **C**, with a speech bubble's tail; inside it an **I**, one upright
stroke of highlighter that is also the waiting text cursor. Geometry lives once in `components/app/logoShapes.js`; the site
(`LogoMark.jsx`) and every icon file (`scripts/generate-icons.mjs`) are drawn from it. A heavier cut is used at 24 px and below.

- **Why a descriptive mark:** six studies found logos that show what is sold raise brand evaluation, mostly for unfamiliar
  brands [12]. Recognition is best for harmonious, moderately elaborate marks (195 logos) [13]. Read as abstracts.
- **Why red, a pen and paper:** of 60 App Store icons for interview practice (US store, 24 Dec 2026) most use a microphone, sound
  wave, chat bubble, tie, code brackets or a face. None shows marking.
- **Colours:** paper line + yellow bar in the room; red line + ink bar on paper; red tile for app icons. The tile is the one
  place red is a background.
- **Motion:** written once on the landing page, repeated while a page loads, and the I blinks on hover and focus. Off with reduced motion.
- Before this, the favicon and home-screen icons were still the React starter logo and the installed app was called "React App".

## Landing feature demos (2026-12-24)
The visitor does each one; nothing plays by itself, and the tabs stop advancing after the first click.

| Tab | What happens | What is real |
|---|---|---|
| Interviewer | Pick a company, give one of three answers, the words you leaned on are highlighted and questioned | Written for the page, and it says so. The app writes its follow-up from your answer (`select_followup_question`) |
| Coding | Edit and run a Two Sum that passes both samples and fails a hidden test | Real Python (MicroPython) in a worker, stopped after 3 s; about 230 KB, fetched when you reach for Run |
| Voice | Answer out loud for up to 30 s: pace and fillers | The app's own counting rules, ported from `confidence_coach.py` and tested on the same sentences. The browser makes the text and may send sound to its maker; the page says so |
| Graph | Pick a missed topic | The real prerequisite graph |

Why hands-on: vendors report higher conversion for interactive demos than video, but independent tests are scarce [14], so no
number from there is used as a target.

## Sources
1. Piepenbrock, Mayr, Buchner: https://docserv.uni-duesseldorf.de/servlets/DerivateServlet/Derivate-31413
2. While and Sarvghad 2024: https://arxiv.org/html/2409.10841v1
3. Tuch et al. 2012: https://research.google/pubs/pub38315/
4. Reinecke et al. 2013: https://kgajos.seas.harvard.edu/papers/reinecke13aesthetics.pdf
5. Wilms and Oberfeld 2018: https://pubmed.ncbi.nlm.nih.gov/28612080/
6. Gnambs 2020: https://link.springer.com/article/10.3758/s13423-020-01772-1
7. Split-attention effect, overview: https://en.wikipedia.org/wiki/Split_attention_effect ; Zhang et al. 2024: https://repository.tudelft.nl/record/uuid:0634ab69-cf74-4498-8f59-b6a53e785618
8. Guskey on Butler's studies: https://edweek.org/education/opinion-grades-versus-comments-what-does-the-research-really-tell-us/2019/06 ; https://kappanonline.org/?p=125283
9. Nanavati and Bias: https://journals.uc.edu/index.php/vl/article/view/5765 ; Dyson 2004: https://gwern.net/doc/design/typography/2004-dyson.pdf
10. Nielsen Norman Group: https://www.nngroup.com/articles/scrolling-and-attention/
11. Wallace et al. 2022: https://jeffhuang.com/papers/Readability_TOCHI22.pdf

12. Luffarelli, Mukesh, Mahmood 2019, JMR 56(5): https://westminsterresearch.westminster.ac.uk/item/qqv8q/let-the-logo-do-the-talking-the-influence-of-logo-descriptiveness-on-brand-equity
13. Henderson and Cote 1998, J. Marketing 62(2), doi 10.1177/002224299806200202
14. Navattic, State of the Interactive Product Demo 2026 (vendor): https://navattic.com/report/state-of-the-interactive-product-demo-2026

Read as abstracts and search summaries, not full papers.
