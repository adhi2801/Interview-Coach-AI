// frontend/src/pages/landing/tryScore.js
//
// Marks one landing-page answer with the real grader: a guest account, a
// session opened on the starter question, the answer, then its result.
// Loaded only when a visitor starts writing.

import api, { postOnce, saveAuth } from "../../lib/api";
import { STARTER } from "./starter";

const GIVE_UP_MS = 200_000; // the server gives up at 3 minutes
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Kept between tries, so trying again never makes a second guest account.
let guest = null;
let session = null;

async function openSession() {
  if (!guest) {
    const { data } = await api.post("/auth/guest");
    saveAuth(data);
    guest = data.user;
  }
  if (!session) {
    const { data } = await postOnce("/session/start", {
      user_name: "Guest", company: "google", role: "Software Engineer", persona: "standard", starter: true,
    });
    // An older server ignores `starter` and asks something else. Marking this
    // answer against a question nobody saw would be worse than not marking it.
    if (data.question !== STARTER.question) throw new Error("Marking isn't available right now. Please try again later.");
    session = data;
  }
}

async function result(jobId, onScored) {
  const giveUp = Date.now() + GIVE_UP_MS;
  let misses = 0;
  for (let delay = 1000; Date.now() < giveUp; delay = Math.min(delay + 100, 3000)) {
    await wait(delay);
    let data;
    try {
      ({ data } = await api.get(`/answer/status/${jobId}`, { timeout: 10000 }));
      misses = 0;
    } catch (err) {
      if (err.status || ++misses > 4) throw err; // a real refusal, or the network is gone
      continue;
    }
    if (data.status === "done") return data;
    if (data.stage === "scored") onScored?.();
    if (data.status === "failed") throw new Error(data.error || "Your answer couldn't be marked. Please try again.");
  }
  throw new Error("Marking took too long. Please try again.");
}

/** Resolves to { user, answer, ...the scoring result }. `onScored` is called once the score is in and the rest is being written. */
export async function markAnswer(answer, onScored) {
  await openSession();
  const { data } = await postOnce("/answer/submit", {
    session_id: session.session_id, question: STARTER.question, answer, category: STARTER.category,
    difficulty: session.difficulty, elo: 1200, company: "google", role: "Software Engineer", persona: "standard",
  }, { timeout: 15000 });
  const marked = await result(data.job_id, onScored);
  const user = { ...guest, elo_rating: marked.new_elo ?? guest.elo_rating };
  saveUser(user);
  api.post(`/replay/${session.session_id}/end`).catch(() => { /* it closes on its own later */ });
  session = null;
  return { ...marked, user, answer };
}

function saveUser(user) {
  guest = user;
  try { localStorage.setItem("user", JSON.stringify(user)); } catch { /* non-fatal */ }
}
