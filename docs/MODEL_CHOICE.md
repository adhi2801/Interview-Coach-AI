# Which model should grade and interview? (draft, 2026-12-18)

Today every AI call uses Claude through the Anthropic SDK; the model is `CLAUDE_MODEL`, default `claude-sonnet-4-6`
(`backend/llm.py`). Grading and coding review use structured outputs (`output_config.format` with a JSON schema).
No call sets `temperature`, prefills the assistant turn or forces `tool_choice`, so moving to a current Claude model
needs no request changes beyond setting the effort level.

## Published prices (per million tokens, input / output)

| Provider | Model | Price | Notes |
|---|---|---|---|
| Anthropic | Claude Sonnet 4.6 (in use) | $3 / $15 | |
| Anthropic | Claude Sonnet 5.5 | $2 / $10 | current Sonnet; a third cheaper than the model in use |
| Anthropic | Claude Opus 5.5 | $4 / $20 | most capable Opus; effort defaults to `medium` |
| Anthropic | Claude Haiku 5.5 | $0.10 / $0.50 | prompts up to 100K tokens |
| Google | Gemini 3.1 Pro | $2 / $12 | up to 200K-token prompts [1][2] |
| Google | Gemini 3.8 Flash | $0.75 / $3.75 | introductory rate to 31 Dec 2026; reported to rise to $1.50 / $7.50 [1][3] |
| Google | Gemini 2.5 Flash-Lite | $0.10 / $0.40 | [3] |

Gemini prices are from third-party aggregators and Google's Cloud pricing page as of December 2026; check
ai.google.dev before relying on them. OpenAI was not priced here.

## Price is not the decision

A grader that disagrees with human interviewers is expensive at any price. The choice is made by measurement, on the
grader evaluation already in the plan:

1. **Labelled set**: ~150 real answers, each scored on the five dimensions by two people independently, so the
   human-human agreement is the ceiling a model can be held to.
2. **Candidates**: Claude Sonnet 4.6 (today), Claude Sonnet 5.5, Claude Haiku 5.5 at low and medium effort, and
   Gemini 3.1 Pro and 3.8 Flash behind the same JSON schema (one provider interface, so the comparison is fair).
3. **Measured per model**: quadratic-weighted Cohen's kappa against each human (bootstrap 95% CI), score consistency
   across 3 re-runs, prompt-injection resistance on the attack suite, p50/p95 latency, and cost per graded answer.
4. **Pick per job**, not one model for everything: the grader needs agreement; live coaching and hints need speed;
   the interviewer's follow-ups need judgement. The winner of each goes into `CLAUDE_MODEL`-style settings per route.

Adding Gemini means a second SDK and a provider interface; it is worth it only if a Gemini model wins a job on this
evaluation. The results table goes in the README either way.

## Sources
1. Google Cloud, Gemini pricing: https://cloud.google.com/gemini-enterprise-agent-platform/generative-ai/pricing
2. MetaCTO, Gemini API pricing: https://www.metacto.com/blogs/the-true-cost-of-google-gemini-a-guide-to-api-pricing-and-integration
3. Aight, Gemini API pricing: https://getaight.ai/blog/gemini-api-pricing/
4. Anthropic model prices: Claude API reference, models table (cached 2026-11-03).
