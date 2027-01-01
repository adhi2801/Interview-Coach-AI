// A scripted backend for browser tests: every API route the tested flows
// touch, plus the live-coaching WebSocket. Requests never leave the page,
// so the tests are deterministic and free (no Claude, no database).

import { readFileSync } from "node:fs";
import { test as base, expect } from "@playwright/test";
import * as H from "./history.js";

// The real seeded topic graph (93 topics, 96 prerequisite edges) with a
// mid-progress candidate's statuses; generated from scripts/seed_topics.py.
export const KNOWLEDGE = JSON.parse(readFileSync(new URL("./topics.json", import.meta.url), "utf8"));

// The app calls its API same-origin at /api (see src/config.js); the
// coaching socket goes to the backend directly.
const API = "**/api/**";
const WS = "ws://localhost:8000";

import { CODING_RUN, CODING_SUBMIT, DRILL, DRILL_RESULT, FORGOT_PASSWORD, OWN_CODE, OWN_CODE_SESSION, REPO, SESSION, USER, authResponse } from "./responses.js";

export { SESSION, USER };

// The session itself is an HttpOnly cookie the page never sees; the app
// only keeps when it runs out. A login due for renewal, and a fresh one.
export const LOGIN_EXPIRES_AT = new Date(Date.now() + 3600_000).toISOString();
export const RENEWED_EXPIRES_AT = new Date(Date.now() + 24 * 3600_000).toISOString();


const SCORES = {
  score_technical: 7, score_communication: 8, score_problem_solving: 7, score_cultural_fit: 7,
  score_confidence: 8, technical_feedback: "Solid.", communication_feedback: "Clear.",
  problem_solving_feedback: "Good.", checks: [
    { text: "Names where the counters live", met: "yes", quote: "a token bucket per key in Redis" },
    { text: "Says what callers see when the counters are unreachable", met: "partly", quote: "" },
    { text: "Bounds how wrong a limit can be between regions", met: "no", quote: "" },
  ], overall_summary: "A solid answer.", manipulation_attempt: false,
};

const FILLER = /\b(um|uh)\b/gi;

const STARTER = (name) => ({
  python: `# ${name} in Python\n`, javascript: `// ${name} in JS\n`,
  cpp: `// ${name} in C++\n`, java: `// ${name} in Java\n`,
});
export const REFERENCE_SOLUTION = "a, b = map(int, input().split())\nprint(a + b)";

// The real extra inputs of one problem: the largest sum of a run of numbers.
const CODE_CHECKS = JSON.parse(readFileSync(new URL("../../backend/data/code_checks.json", import.meta.url), "utf8"))["best-revenue-streak"];

export const PROBLEMS = {
  two_sum: {
    id: 1, slug: "two_sum", title: "Two Sum", difficulty: 4, description: "Add two numbers.",
    starter_code: STARTER("two_sum"), sample_test_cases: [{ input: "1 2", expected_output: "3" }], topics: ["arrays", "hash_maps"],
    has_reference_solution: true,
  },
  reverse_words: {
    id: 2, slug: "reverse_words", title: "Reverse Words", difficulty: 4, description: "Reverse them.",
    starter_code: STARTER("reverse_words"), sample_test_cases: [{ input: "a b", expected_output: "b a" }], topics: ["strings"],
    has_reference_solution: false,
  },
};

export const test = base.extend({
  // "empty" = a brand-new account; "rich" = three weeks of real-looking use.
  history: ["empty", { option: true }],

  backend: async ({ page, history }, use) => {
    const rich = history === "rich";
    const calls = [];
    const socket = { urls: [], received: [] };
    let nextPicks = 0; // like the real endpoint, /coding/next varies between calls
    const preferences = {}; // PATCH /user/preferences persists for the test
    const submitted = new Set(); // problem ids this account has submitted, as the real API tracks
    let account = null; // set by /auth/guest and /auth/claim, as the real API would

    // Without it the examples go to the server, as when the download fails.
    await page.route("https://cdn.jsdelivr.net/pyodide/**", (route) => route.abort());
    await page.route(`${API}/**`, async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^\/api/, "");
      const method = req.method();
      calls.push({ method, path, body: req.postDataJSON?.() ?? null, auth: req.headers().authorization, mode: req.headers()["x-session-mode"] });
      const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

      if (method === "OPTIONS") return route.fulfill({ status: 204 });
      if (path === "/auth/login") {
        const { password } = req.postDataJSON();
        return password === "correct-horse"
          ? json(200, authResponse(LOGIN_EXPIRES_AT))
          : json(401, { error: "Invalid email or password" });
      }
      if (path === "/auth/change-password") {
        const { current_password } = req.postDataJSON();
        return current_password === "correct-horse"
          ? json(200, authResponse(RENEWED_EXPIRES_AT))
          : json(400, { error: "Current password is incorrect" });
      }
      if (path === "/auth/guest") {
        account = { ...USER, id: 2, email: null, name: "Guest", is_guest: true };
        return json(200, { user: account, expires_at: LOGIN_EXPIRES_AT });
      }
      if (path === "/auth/claim") {
        const { name, email } = req.postDataJSON();
        account = { ...account, name, email: email.toLowerCase(), is_guest: false };
        return json(200, { user: account, expires_at: RENEWED_EXPIRES_AT });
      }
      if (path === "/auth/logout-all" || path === "/auth/logout") return json(200, { status: "ok" });
      if (path === "/auth/refresh") return json(200, authResponse(RENEWED_EXPIRES_AT));
      if (path === "/auth/forgot-password") {
        return json(200, FORGOT_PASSWORD);
      }
      if (path === "/auth/reset-password") {
        return req.postDataJSON().token === "good-token"
          ? json(200, authResponse(RENEWED_EXPIRES_AT))
          : json(400, { error: "This reset link has already been used or has expired. Ask for a new one." });
      }
      if (path === "/user/preferences" && method === "PATCH") {
        const { key, value } = req.postDataJSON();
        preferences[key] = value;
        return json(200, { status: "ok", preferences });
      }
      if (path === "/repo/look") {
        return /missing/.test(req.postDataJSON().repo)
          ? json(404, { error: "We can't open this repository. Check the address, and that it is public.", code: "repo_unusable" })
          : json(200, REPO);
      }
      if (path === "/session/start") return json(200, req.postDataJSON().repo ? OWN_CODE_SESSION : SESSION);
      if (path === "/topics/status") return json(200, { topics: KNOWLEDGE.topics });
      if (path.startsWith("/study-plan/")) {
        const topic = decodeURIComponent(path.split("/").pop());
        const steps = [topic].map((name) => ({ name, description: KNOWLEDGE.descriptions[name] || "" }));
        // The real endpoint returns the whole chain; descriptions for every node suffice here.
        for (const name of Object.keys(KNOWLEDGE.descriptions)) steps.push({ name, description: KNOWLEDGE.descriptions[name] });
        return json(200, { topic, company: null, steps });
      }
      if (path === "/drills") {
        const id = calls.filter((c) => c.path === "/drills").length;
        return json(200, { id, topic: req.postDataJSON().topic, ...DRILL, before: id > 1 ? [{ met: 1, of: 3, at: new Date().toISOString().slice(0, -1) }] : [] });
      }
      if (/^\/drills\/\d+\/answer$/.test(path)) return json(200, DRILL_RESULT);
      if (path === "/coding/next") {
        const slug = nextPicks++ % 2 === 0 ? "two_sum" : "reverse_words";
        return json(200, { id: PROBLEMS[slug].id, slug, title: PROBLEMS[slug].title, difficulty: 4 });
      }
      if (path === "/coding/progress") return json(200, { problems: [...submitted].map((id) => ({ id, passed: 2, total: 3, solved: false })) });
      if (path === "/coding/problems") {
        return json(200, { languages: ["python", "javascript", "cpp", "java"], problems: Object.values(PROBLEMS).map(({ id, slug, title, difficulty, topics }) => ({ id, slug, title, difficulty, topics })) });
      }
      if (/^\/coding\/problems\/[^/]+\/solution$/.test(path)) {
        const problem = PROBLEMS[path.split("/")[3]];
        return submitted.has(problem.id)
          ? json(200, { language: "python", code: REFERENCE_SOLUTION })
          : json(403, { error: "Submit your own solution first, then the reference solution opens up." });
      }
      if (/^\/coding\/problems\/[^/]+\/checks$/.test(path)) return json(200, CODE_CHECKS);
      if (path.startsWith("/coding/problems/")) {
        const problem = PROBLEMS[path.split("/").pop()];
        return json(200, { ...problem, reference_solution_unlocked: problem.has_reference_solution && submitted.has(problem.id) });
      }
      if (path === "/coding/run") {
        return json(200, CODING_RUN);
      }
      if (path === "/coding/try") return json(200, { input: req.postDataJSON().input, actual: "42", stderr: "" });
      if (path === "/coding/submit") {
        submitted.add(req.postDataJSON().problem_id);
        return json(200, CODING_SUBMIT);
      }
      if (path === "/ws/coaching/42/ticket") return json(200, { ticket: "short-lived-ticket" });
      if (path === "/question/clarify") {
        const asked = calls.filter((c) => c.path === "/question/clarify").length;
        return json(200, { reply: `About ${asked}00 requests a second per customer.`, left: 4 - asked });
      }
      if (path === "/answer/submit") return json(200, { job_id: 7, status: "processing" });
      if (path === "/answer/status/7") {
        // Another try at the same question, as the server counts them.
        const sent = calls.filter((c) => c.path === "/answer/submit").map((c) => c.body.question);
        const attempt = sent.filter((q) => q === sent.at(-1)).length;
        const scores = attempt === 1 ? SCORES : { ...SCORES, score_technical: 9, checks: SCORES.checks.map((c) => ({ ...c, met: "yes", quote: "token bucket" })) };
        return json(200, {
          status: "done", scores, attempt, overall_score: 7.4, gaps: [], gap_analysis_unavailable: false,
          peer_comparison: { percentile: null, tier: "insufficient_data", total_attempts: 0 },
          new_elo: 1212, next_question: "Now make it multi-region.", next_scenario: "", next_constraints: [],
          next_ask: "", next_category: "system_design", answer_id: 99, next_follows_up: true,
          next_code: calls.some((c) => c.path === "/session/start" && c.body?.repo) ? { ...OWN_CODE, start: 40, end: 48 } : null,
        });
      }
      const fixtures = {
        "/health": { status: "ok", database: "ok", cache: "ok" },
        "/companies": { companies: ["google", "amazon"] },
        // Mirrors backend/engines/company_dna.py and ROLE_ELO_BANDS.
        "/companies/google/profile": {
          name: "Google", focus_areas: "algorithms data-structures system-design scalability",
          behavioral_framework: "STAR method aligned with Google's 4 core attributes",
          typical_rounds: "2x Coding · 1x System Design · 1x Googley", difficulty_bias: 1.3,
          question_style: "Open-ended, ambiguous, expects clarifying questions",
          red_flags: ["No clarifying questions", "Skips edge cases", "Can't estimate complexity"],
          green_flags: ["Structured approach", "Thinks out loud", "Tests their own solution"],
          values: ["Googleyness", "General Cognitive Ability", "Leadership", "Role-Related Knowledge"],
        },
        "/roles/elo-bands": {
          "Software Engineer — L3": { label: "L3 Band", low: 900, high: 1049 },
          "Senior Engineer — L4": { label: "L4 Band", low: 1050, high: 1199 },
          "Backend Engineer — L4": { label: "L4 Band", low: 1050, high: 1199 },
          "Frontend Engineer — L4": { label: "L4 Band", low: 1050, high: 1199 },
          "ML Engineer": { label: "ML Band", low: 1100, high: 1249 },
          "Staff Engineer — L5": { label: "L5 Band", low: 1200, high: 1399 },
          "Systems Architect": { label: "Staff Band", low: 1400, high: 1599 },
        },
        "/topics": { topics: [] },
        "/topics/status": { topics: [] },
        "/user/sessions": { sessions: rich ? H.SESSIONS : [] },
        "/user/activity": { activity: rich ? H.ACTIVITY : [] },
        "/user/skill-radar": rich ? H.RADAR : { radar: null, sample_size: 0 },
        "/user/gap-queue": rich ? H.GAP_QUEUE : { critical_gap: null, queue: [] },
        "/user/skill-matrix": rich ? H.SKILL_MATRIX : { categories: [], total_touched: 0, total_topics: 0 },
        "/user/profile-summary": { ...(rich ? H.PROFILE : { ...USER, total_sessions: 0, avg_score: null, bracket: null }), ...(account || {}), preferences },
        "/replays": { replays: rich ? H.REPLAYS : [] },
        "/user/me/export": { format: "interview-coach-export/1", account: account || USER, sessions: [], answers: [], replays: [], coding_submissions: [] },
        "/coding/submissions": { submissions: rich ? H.SUBMISSIONS : [] },
      };
      if (/^\/replay\/\d+$/.test(path)) {
        return rich ? json(200, { ...H.REPLAY_DETAIL, session_id: Number(path.split("/").pop()) }) : json(404, { error: "Replay not found" });
      }
      return json(200, fixtures[path] ?? {});
    });

    await page.routeWebSocket(`${WS}/ws/coaching/**`, (ws) => {
      socket.urls.push(ws.url());
      ws.onMessage((raw) => {
        if (typeof raw !== "string") { // a recording: socket.voice says what comes back, and when
          socket.recordings = (socket.recordings || 0) + 1;
          const { reply, after = 0 } = socket.voice;
          setTimeout(() => ws.send(JSON.stringify(reply)), after);
          return;
        }
        const msg = JSON.parse(String(raw));
        socket.received.push(msg);
        if (msg.type === "ping") ws.send(JSON.stringify({ type: "pong" }));
        if (msg.type === "reset") ws.send(JSON.stringify({ type: "reset_ack" }));
        if (msg.type === "text_chunk") {
          const fillers = (msg.text.match(FILLER) || []).length;
          ws.send(JSON.stringify({
            type: "coaching_update", confidence_score: 8, words_per_minute: null, pace_source: "typing",
            fillers_found: [], filler_count: fillers, word_count: msg.text.split(/\s+/).length,
            suggestion: "Keep going.", intervention: null,
          }));
        }
      });
    });

    await use({ calls, socket });
  },

  signedIn: async ({ page }, use) => {
    await page.addInitScript(([expiresAt, user]) => {
      localStorage.setItem("session_expires_at", expiresAt);
      localStorage.setItem("user", JSON.stringify(user));
    }, [LOGIN_EXPIRES_AT, USER]);
    await use(true);
  },
});

export { expect };

// Wait for one-off transitions to end, so a contrast check never reads a
// colour halfway through a fade. Endless and scroll-driven ones are left out.
export const settled = (page) => page.waitForFunction(() => document.getAnimations()
  .every((a) => a.playState !== "running" || a.timeline !== document.timeline || a.effect?.getComputedTiming().iterations === Infinity));

// The browser's own Python, from the installed package instead of the CDN.
export const servePython = (page) => page.route("https://cdn.jsdelivr.net/pyodide/**", (route) => route.fulfill({
  path: `node_modules/pyodide/${new URL(route.request().url()).pathname.split("/").pop()}`,
  headers: { "access-control-allow-origin": "*" },
}));
