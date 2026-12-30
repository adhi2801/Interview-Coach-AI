# Aptitude test: research, design and limits

Searched on 2026-12-30. Search summaries were read, not the papers or the products, so treat each line as a lead.

| Source | What it reports | What we do |
|---|---|---|
| [IT services tests compared](https://lifescoretest.com/assessments/guides/it-services-assessments), [2026 patterns](https://dev.to/skills101india/placement-test-patterns-compared-tcs-infosys-wipro-accenture-and-7-more-2026-4dfc) | Numerical, logical and verbal nearly everywhere, pseudocode at some; the sources disagree on counts and times | Three sections. No "TCS mode": the numbers aren't settled |
| [SHL Verify G+ fact sheet](https://service.shl.com/docs/Verify_G%20plus_Fact_Sheet.pdf) | 30 questions over three abilities, adaptive | Sections take turns, difficulty follows the answers |
| [Item generation, 2020](https://www.frontiersin.org/articles/10.3389/fpsyg.2020.00945/full) | Difficulty comes from the structure of a question; surface details change little | Levels add steps, clues and conditions, not only bigger numbers |
| [Elo in learning systems](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf), [2025 analysis](https://pure.uva.nl/ws/files/271920922/1-s2.0-S2666920X25000165-main.pdf) | Works without calibration first, but ratings can drift when they also choose the questions | A plain staircase for now, and no ability score shown as fact |
| [Retesting, 50 studies](https://depaul.elsevierpure.com/en/publications/retesting-in-selection-a-meta-analysis-of-practice-effects-for-te/) | Scores rise on a retest by 0.26 of a standard deviation | No claim on the page about how much practice helps |

**Others.** One search on [practice sites](https://blog.assessment-training.com/practice-tests/best-websites-for-aptitude-test-practice) gave no reliable facts about
question counts, repeats or adaptivity, and none was tried. So nothing here says we are better than them yet. That comparison is still owed.

## Decisions

| Decision | Why |
|---|---|
| Code writes the questions and works out the answers, no AI | A wrong key would teach something false. It also costs nothing |
| `tests/test_aptitude_engine.py` solves the questions again from their own words | The first run found codes with two valid answers and a program with missing brackets. |
| Each wrong option is what a named mistake gives | Choosing it says something. "Usually means" is as far as it goes: people also guess |
| At least 50 different questions of every type at every level, by test; none comes back within 60 tests while new ones are left | The first version had types with 9 |
| Up half a level after a right answer, down one after a wrong one | Settles where two in three are right |
| "I'm sure" or "not sure" instead of one button | Being wrong while sure is worth knowing, and it takes no extra step |
| No percentile | There is nobody to compare with |

## Not known yet

- Whether level 4 is really harder than level 3 for people. No one has taken a test.
- Whether 75 seconds a question is right.
- Number series can always be continued by another rule; the answer is the simplest one we know of.
- Series are checked against the six rules we use. Another rule could still give another answer.
- Verbal questions are missing. They need writing and checking by people.
