# Is there something better for each part?

Checked on 2026-12-25. "Page" means the maker's own page or file was read. "Summary" means a search summary, not checked further.

## Running code

| Option | What was found | Read | Decision |
|---|---|---|---|
| Judge0 on RapidAPI (now) | Paid plans from €27 a month for 2,000 runs a day. No free plan on [judge0.com](https://judge0.com); [another vendor's check](https://onlinecompiler.io/judge0-alternatives) says there is none any more | page, summary | Kept for Submit only |
| Python in the browser ([Pyodide](https://pyodide.org) 314, Python 3.14) | About 6 MB once, then cached. No server, queue or bill. Runs only on the person's own machine | files measured | **Used for Run in Python** |
| [Vercel Sandbox](https://vercel.com/docs/sandbox/pricing) | Free plan has 5 CPU hours and 5,000 sandboxes a month, and pauses instead of charging | page | Best candidate to replace Judge0 for Submit. Not tried yet |
| [E2B](https://e2b.dev/pricing) | $100 once, then paid | page | No: it runs out |
| Cloudflare Sandbox | Two summaries say it needs a $5 a month plan | summary | No, while money is the limit |
| Judge0 on our own server | Railway staff said it [can't give containers the rights it needs](https://station.railway.com/questions/inquiry-regarding-privileged-container-p-b1cb3a6e) | summary | No |

Submit can't move to the browser: the hidden tests would be visible and the result could be faked.

**Wrong labels found.** The editor said Python 3.11, C++ 20 and Java 17, while the ids we sent mean Python 3.8.1, GCC 9.2 and
Java 13 in [Judge0's own list](https://ce.judge0.com/languages/all). The ids now match the labels, and a test keeps them together. All 83
reference solutions gave the right output on all 904 tests in Python 3.14. The new ids have not been run through our RapidAPI key yet.

## The rest

| Part | Now | What was found | Decision |
|---|---|---|---|
| AI models | Groq | [Groq's base limits](https://console.groq.com/docs/rate-limits): 100 requests and 200,000 tokens a day for each model we use, 8,000 tokens a minute | Enough to build and demo, not for many visitors. See below |
| Speech to text | faster-whisper on our server | Groq's `whisper-large-v3-turbo` is a much larger model: 100 requests and 2 hours of audio a day on the same page | Worth comparing on real recordings once there is a key. Recordings would then leave our server, so the privacy page has to change first |
| Comparing questions | all-MiniLM-L6-v2 | Newer small models score higher on general tests ([MongoDB's own table](https://mongodb.com/company/blog/engineering/leaf-distillation-state-of-the-art-text-embedding-models): 63.97 against 59.03). Nothing was found on spotting repeated questions | Kept. It separated our 16 pairs; switch only if another does better on real ones |
| Grading model | gpt-oss-120b | No study found that compares it with newer open models on this kind of grading | Decide with `grader_eval/`, not with a leaderboard |

**What the Groq limit means.** Grading one answer may use around 4,000 tokens (an estimate: no call has been made). That is about 50 answers a day
for the whole site, or 10 interviews, and about two graded a minute.
