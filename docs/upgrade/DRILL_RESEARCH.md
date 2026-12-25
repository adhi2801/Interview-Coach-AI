# Five-minute drills: research, design and limits

Searched on 2026-12-25. Only search summaries were read, not the papers or the apps, so treat each line as a lead.

| Source | What it reports | What we do |
|---|---|---|
| [Spaced retrieval practice, 2020 meta-analysis](https://link.springer.com/10.1007/s10648-020-09572-8) | Spaced practice beats massed practice (g = 0.74); growing the gaps adds almost nothing (g = 0.03) | Each drill shows when the last one was. No schedule yet |
| [Conditions of retrieval practice](https://pmc.ncbi.nlm.nih.gov/articles/PMC10950551) | Recall can do nothing, or harm, when someone can't answer and gets no feedback | Every drill ends with each point and one strong answer, whatever was written |
| [Retrieval practice in general](https://link.springer.com/10.1007/s10648-021-09595-9) | Helps across ages and subjects, mostly with effects that aren't large | No claim on the page about how much it helps |
| [Spacing in mathematics, 2025](https://eric.ed.gov/?id=EJ1478558) | A smaller effect there (g = 0.28) | Same |

**Others.** Store listings describe short daily drills with AI feedback:
[ArchSim](https://apps.apple.com/us/app/id6756310915), [StackReady](https://apps.apple.com/af/app/stackready-interview-practice/id6760689462),
[SkillGaps](https://apps.apple.com/us/app/skillgaps/id6764306420). None was tried. So drills are not new. Ours start from a gap found in the
person's own interview answers, and each point is shown with their own words.

## Decisions

| Decision | Why |
|---|---|
| Never moves the rating or the topic map | It is practice, often right after reading about the topic |
| 3 or 4 points, no score out of 10 | One short answer is too little evidence for a fine scale |
| A quote the server can't find in the answer loses that point a step | Same rule as interview grading |
| Written again once if it is generic, too long or repeats an earlier drill | Same checks as interview questions, but no second model's review, to spare the free plan |
| An unanswered drill is handed back for a day | A refresh must not cost another AI call |
| The strong answer is labelled as written by the AI | It can be wrong |

## Not known yet

- No drill has been written or graded by a live model. That needs the Groq key.
- Whether the strong answer always meets its own points. Nothing checks it.
- Whether drills help the people using this app.
