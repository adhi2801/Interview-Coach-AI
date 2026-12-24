# Page research: colour, placement, navigation and calm

Researched 24 December 2026. It covers what the evidence says, what we measured
on our own pages, and what we changed. Most papers were read as abstracts or
search summaries, not in full; treat the wording here as a summary.

## The rule for every page

1. One main job, and at most one loud button on the first screen.
2. Nothing moves by itself while someone reads, thinks or answers. Motion
   answers something the person did, then stops.
3. Show what is needed now. Offer the rest behind a clearly named button.
4. The menu is visible wherever it fits.
5. Text is 14px or larger, lines are 80 characters or shorter, and targets are
   at least 24px (44px where the layout allows).

## What the evidence says

| Finding | Strength for us | Source |
|---|---|---|
| More complex web pages went with higher arousal and more negative feeling (36 screenshots, 48 people) | Moderate: small study, passive viewing | [Visual complexity of websites](https://bvbvf1.bib-bvb.de/vufind/PrimoRecord/cdi_proquest_miscellaneous_34840411) |
| Interesting but irrelevant extras lower learning (58 studies, over 7,500 students) | Good: meta-analysis, but of lessons, not web apps | [Seductive details inhibit learning](https://news.wsu.edu/press-release/2020/03/19/seductive-details-inhibit-learning) |
| A 2026 meta-analysis (50 studies) found the same effect, but small | Good; read from the press release only | [EurekAlert](https://www.eurekalert.org/news-releases/1127304) |
| Movement that starts by itself, lasts over 5 seconds and sits beside other content needs a way to pause, stop or hide it | A requirement (WCAG 2.2.2, level A) | [W3C](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide) |
| Hiding desktop navigation makes it much harder to discover | Good: user study | [NN/g](https://www.nngroup.com/articles/hamburger-menus/) |
| Targets: 24px minimum at level AA | A requirement | [W3C](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) |
| Clear headings let people scan in layers | Good: eye tracking | [NN/g](https://nngroup.com/articles/text-scanning-patterns-eyetracking/) |
| "Red harms performance" is not supported | Good: a review of earlier claims | [Gnambs 2020](https://link.springer.com/article/10.3758/s13423-020-01772-1) |

Not found: a study that measures how decorative motion on a web app affects
reading or interview practice. Our "nothing moves by itself" rule is a
judgement based on the findings above, not a proven result.

## What we measured, before the changes

`e2e/design-audit.spec.js` checks 16 pages at phone, laptop and desktop size.
Run it with `DESIGN_AUDIT=<folder> npx playwright test e2e/design-audit.spec.js`.

| Problem | Where |
|---|---|
| Three background lights drifted without end | Every signed-in page checked, including the interview room |
| Menu hidden below 1280px | Every signed-in page with the menu, on laptops |
| Scroll was locked for 2,400px while the demo played | Landing |
| 93 topic buttons shown at once | Landing |
| 14 to 20 screens long | Landing |
| Text of 13px and 13.5px | Landing demo |
| Targets under 24px | Menus, "Edit name", "Show every subject" |
| No main heading | Interview room and debrief |
| Broken description list for screen readers | Setup |

Already good: no page scrolled sideways, and no page had more than one loud
button on its first screen.

## What we changed

- **Background:** the coloured lights stay, but they no longer move.
- **Menu:** visible from 1024px, with 44px targets.
- **Landing demo:** the first step plays once. After that the visitor presses
  Next or picks a step. Scrolling is never locked.
- **Landing topics:** opens on the subjects behind one example gap. "Show all
  93 topics" opens the rest.
- **Landing film:** about 30% shorter.
- **Headlines:** sized by window height as well as width, so the main button is
  on the first screen of a 1536×730 window.
- **Structure:** main headings added, and the setup list repaired.

## Measured again, after the changes

16 pages at three sizes. No accessibility violation found by axe, no text under
14px, no target under 24px, and at most one loud button on each first screen.
Every page checked has a main heading; the interview room's was added after this
run. At 1536×730 the landing page went from 19.6 to 13.5 screens, and its topic
map from 93 buttons to 25.

Automatic checks find only some accessibility problems, and many targets are
still between 24px and 44px.

## Colour

- Dark violet room: the quiet background. It carries no meaning.
- Paper: the thing to read or write on.
- Yellow: the next action, or a gap to work on.
- Red pen: the grader's marks. It is not used to alarm.
- Green: solid. It always comes with a word, never colour alone.

## What a new feature must do to get on the landing page

1. It works in the live product first.
2. It helps a visitor decide to try the product. Otherwise it belongs on "How
   it's built" or in the README.
3. It replaces something weaker. The page does not get longer.

| Planned feature | Place |
|---|---|
| Free try, marking the visitor's own answer | Replaces the example demo |
| Interviewer that speaks and follows up | Inside that demo |
| Interview on your own code | One tab in Features |
| Grader accuracy report | Proof section, with measured numbers |
| Queue, retries, tracing | "How it's built" only |

## Still untested

No real person has tried this design. Three to five people using it while
thinking aloud would tell us more than another round of reading.

## Interview room: what shows while you answer (2026-12-24)

- One study found that visible timers lowered children's anticipatory anxiety ([PMC12731990](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12731990/)). No evidence on adults was found, so keeping the time left on screen is a judgement.
- Evidence on watching your own performance under pressure is mixed. The rating and the live confidence number were removed from the answering screen as a judgement; coaching can be hidden.
- While an answer is scored, the page names the real stage it is at. It never shows an invented percentage.

## Landing features: working panels, not slides (2026-12-24)

- User feedback: the section "looks like ppt". Causes found in the code: tabs changed by themselves every 7 s, each tab was a title, a paragraph and ticked bullets beside a demo, and the interviewer only took prepared answers.
- Now nothing changes by itself. Each panel is the product at full width, and it fits a 730 px high laptop screen (tested).
- The interviewer reads the visitor's own words through `/landing/pushback`: fixed questions, 800 characters, three rounds, the guest allowance. If the AI can't be reached, a suggestion gets a prepared reply and the page says so.
