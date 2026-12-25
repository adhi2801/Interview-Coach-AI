// Response bodies the mock API (fixtures.js) returns for the core flows.
// Kept free of Playwright imports so a unit test can check them against
// contracts/api-responses.json — the same file the backend tests check the
// real API against — and the mocks can't quietly drift from the backend.

export const USER = { id: 1, email: "ada@example.com", name: "Ada", elo_rating: 1200, is_guest: false };

// What the web app gets: the token itself arrives as an HttpOnly cookie.
export const authResponse = (expiresAt) => ({ user: USER, expires_at: expiresAt });

export const FORGOT_PASSWORD = {
  status: "ok",
  message: "If an account uses that email, a reset link is on its way. It works for 30 minutes.",
};

export const SESSION = {
  session_id: 42, question: "Design a rate limiter for a public API.", persona: "standard",
  scenario: "Your public API serves 10k requests per second.", constraints: ["Must fail open"],
  ask: "How would you design it?", category: "system_design", sub_category: "", code: null, difficulty: 4,
  company_profile: { name: "Google" },
};

// The same interview on the candidate's own code.
const LIMITER = ["def allow(self, key, limit):", "    with self.lock:", "        bucket = self.buckets.get(key)",
  "        if bucket is None:", "            bucket = self.buckets[key] = [limit, time.time()]", "        if bucket[0] <= 0:",
  "            raise LimitReached(key)", "        bucket[0] -= 1", "        return True"];
export const REPO = { owner: "ada", name: "limits", commit: "a1b2c3d4".repeat(5), files: ["src/limiter.py", "src/store.py"], languages: ["Python"] };
export const OWN_CODE = {
  path: "src/limiter.py", start: 5, end: 13, language: "Python", text: LIMITER.join("\n"), repo: "ada/limits", commit: REPO.commit,
};
export const OWN_CODE_SESSION = {
  ...SESSION, question: "Every caller of allow takes the same lock. What happens under load?", constraints: [],
  scenario: "Every caller of allow takes the same lock.", ask: "What happens under load?", category: "concurrency", code: OWN_CODE,
};

export const CODING_RUN = {
  results: [{ passed: true, input: "1 2", expected: "3", actual: "3", stderr: "" }],
  passed_count: 1,
  total: 1,
};

export const CODING_SUBMIT = {
  submission_id: 5, tests_passed: 2, tests_total: 2, complexity_estimate: "O(1)", cleanliness_score: 8,
  naming_score: 9, feedback: "Clean and direct.", quality_review_unavailable: false, previous_elo: 1200, new_elo: 1216,
};

// POST /drills and POST /drills/{id}/answer (backend/api/routes/drills.py).
export const DRILL = {
  situation: "A checkout service reads stock from a replica that runs 4 seconds behind the primary.",
  ask: "How do you stop it selling the last item twice?",
};
export const DRILL_RESULT = {
  checks: [
    { text: "Says where the deciding write happens", met: "yes", quote: "The primary decides" },
    { text: "Says what the second buyer sees", met: "partly", quote: "" },
    { text: "Accepts stale reads somewhere", met: "no", quote: "" },
  ],
  wrong: "",
  strong_answer: "Let the primary decide with a conditional update, and tell the second buyer it has just sold out.",
};
