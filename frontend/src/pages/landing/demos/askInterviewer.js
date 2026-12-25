// Sends what the visitor said to the real interviewer. Loaded only when used.
import api from "../../../lib/api";
import { ensureGuest } from "../guest";

/** Resolves to {hit, back}: the words it picks at, and what it says. */
export async function askInterviewer(company, answer, earlier) {
  await ensureGuest();
  const { data } = await api.post("/landing/pushback", { company, answer, earlier });
  return data;
}
