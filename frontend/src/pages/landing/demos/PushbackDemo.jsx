// frontend/src/pages/landing/demos/PushbackDemo.jsx
//
// The interviewer tab: pick a company, answer its question in your own words,
// and the real interviewer picks at what you said, up to three times. The
// suggestions have a reply written in advance, used only when the AI can't be
// reached, and then the page says so.

import React, { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { cn } from "../../../lib/utils";
import { ease } from "../../../lib/motion";
import { COMPANY_SIM_DATA, DEMO_KEYS } from "../content";
import { PUSHBACK } from "./pushback";

const NAMES = { google: "Google", meta: "Meta", amazon: "Amazon", microsoft: "Microsoft", apple: "Apple", netflix: "Netflix", startup: "A startup" };
const ROUNDS = 3;
const load = () => import("./askInterviewer");

function Said({ say, hit }) {
  const at = hit ? say.indexOf(hit) : -1;
  if (at < 0) return say;
  return (
    <>
      {say.slice(0, at)}
      <motion.mark initial={{ backgroundSize: "0% 100%" }} animate={{ backgroundSize: "100% 100%" }} transition={{ duration: 0.4, ease: ease.expo }}
        className="bg-transparent bg-linear-to-r from-[#ffe14d] to-[#ffe14d] bg-no-repeat text-[#1b1938]">{hit}</motion.mark>
      {say.slice(at + hit.length)}
    </>
  );
}

export default function PushbackDemo() {
  const [company, setCompany] = useState("meta");
  const [turns, setTurns] = useState([]);
  const [draft, setDraft] = useState("");
  const [state, setState] = useState({ busy: false, error: "" });
  const thread = useRef(null);
  const box = useRef(null);
  const asking = useRef(0); // a reply to a question that was left is dropped
  const sim = COMPANY_SIM_DATA[company];
  const over = turns.length >= ROUNDS && !state.busy;

  useEffect(() => { thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: "smooth" }); }, [turns]);

  function open(next) {
    asking.current++;
    setCompany(next);
    setTurns([]);
    setDraft("");
    setState({ busy: false, error: "" });
  }

  async function send(e) {
    e.preventDefault();
    const say = draft.trim();
    if (state.busy) return;
    if (!say) { box.current?.focus(); return; }
    const mine = ++asking.current;
    const earlier = turns.map((t) => ({ said: t.say, back: t.back }));
    setTurns((all) => [...all, { say }]);
    setDraft("");
    setState({ busy: true, error: "" });
    const answered = (reply) => setTurns((all) => [...all.slice(0, -1), { say, ...reply }]);
    try {
      const { askInterviewer } = await load();
      const reply = await askInterviewer(company, say, earlier);
      if (asking.current !== mine) return;
      answered(reply);
      setState({ busy: false, error: "" });
    } catch (err) {
      if (asking.current !== mine) return;
      const written = PUSHBACK[company].find((o) => o.say === say);
      if (written) answered({ hit: written.hit, back: written.back, written: true });
      else { setTurns((all) => all.slice(0, -1)); setDraft(say); }
      setState({ busy: false, error: written ? "" : err.message || "The interviewer can't be reached. Please try again." });
    }
    box.current?.focus({ preventScroll: true });
  }

  return (
    <div className="grid gap-6 lg:h-[clamp(24rem,calc(100svh-18rem),30rem)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] lg:gap-10">
      <div className="flex flex-col">
        <div role="group" aria-label="Company" className="flex flex-wrap gap-2">
          {DEMO_KEYS.map((k) => (
            <button key={k} type="button" aria-pressed={k === company} onClick={() => open(k)}
              className={cn("min-h-11 rounded-lg px-3.5 text-[15px] font-semibold transition-colors", k === company ? "bg-[#ffe14d] text-[#1b1938]" : "bg-white/10 text-white hover:bg-white/20")}>
              {NAMES[k]}
            </button>
          ))}
        </div>
        <p className="mt-6 text-[16px] leading-relaxed text-[#e3dffb]">{sim.context}</p>
        <p id="pushback-ask" className="mt-2.5 text-balance font-headline text-[23px] font-bold leading-[1.16] tracking-[-0.02em] text-white xl:text-[27px]">{sim.ask}</p>
        <ul className="mt-5 grid gap-2 border-l border-white/25 pl-4 text-[15px] leading-snug text-[#e3dffb] max-sm:hidden">
          {sim.constraints.map((c) => <li key={c}>{c}</li>)}
        </ul>
      </div>

      <div className="flex min-h-[25rem] flex-col overflow-hidden rounded-xl bg-[#f4f5fb] text-[#1b1938] shadow-[0_30px_70px_-28px_rgb(4_0_30/0.9)] lg:min-h-0">
        <p className="flex shrink-0 items-center gap-2.5 border-b border-[#1b1938]/12 px-5 py-3 text-[15px] text-[#55537a]">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#5a3fd6]" />
          <span className="font-semibold text-[#1b1938]">{sim.persona} interviewer</span>
          {turns.length > 0 && <span className="ml-auto tabular-nums">{Math.min(turns.length, ROUNDS)} of {ROUNDS}</span>}
        </p>
        <div ref={thread} role="log" aria-label="Conversation" tabIndex={0} className="max-h-[22rem] min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 lg:max-h-none">
          {turns.length === 0 && (
            <div className="grid gap-2">
              <p className="text-[16px] text-[#55537a]">What do you say? Write your own, or start from one of these.</p>
              {PUSHBACK[company].map((o) => (
                <button key={o.say} type="button" onClick={() => { setDraft(o.say); box.current?.focus({ preventScroll: true }); }}
                  className="min-h-11 rounded-lg border border-[#1b1938]/20 px-4 py-2.5 text-left text-[17px] leading-snug transition-colors [font-family:var(--script)] hover:border-[#5a3fd6] hover:bg-white">
                  {o.say}
                </button>
              ))}
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className="mb-5 last:mb-0">
              <p className="ml-auto w-fit max-w-[88%] rounded-lg bg-white px-4 py-3 text-[18px] leading-snug [font-family:var(--script)]"><Said {...t} /></p>
              {t.back ? (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: ease.expo }}>
                  <p className="mt-3 max-w-[94%] text-pretty font-headline text-[20px] font-bold leading-[1.2] tracking-[-0.02em] sm:text-[23px]">{t.back}</p>
                  {t.written && <p className="mt-1.5 text-[15px] text-[#55537a]">The AI can't be reached right now. This reply was written in advance.</p>}
                </motion.div>
              ) : <p className="mt-3 text-[16px] text-[#55537a]">Thinking about what you said…</p>}
            </div>
          ))}
        </div>
        {over ? (
          <p className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#1b1938]/12 px-5 py-4 text-[16px]">
            That's three rounds. In the app, this answer is then scored.
            <button type="button" onClick={() => open(company)} className="min-h-11 rounded-full bg-[#1b1938] px-5 text-[15px] font-semibold text-white hover:bg-[#3a3570]">Start again</button>
          </p>
        ) : (
          <form onSubmit={send} className="shrink-0 border-t border-[#1b1938]/12 p-3">
            {state.error && <p role="alert" className="px-2 pb-2 text-[15px] font-medium text-[#b3152f]">{state.error}</p>}
            <div className="flex items-end gap-2">
              <textarea ref={box} rows={2} maxLength={800} value={draft} aria-label={turns.length ? "Your reply" : "Your answer"} aria-describedby="pushback-ask pushback-note"
                onFocus={load} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }}
                placeholder={turns.length ? "Defend it, or change your mind." : "Say it in your own words."}
                className="min-w-0 flex-1 resize-none rounded-lg border border-[#1b1938]/55 bg-white px-3.5 py-2.5 text-[17px] leading-snug placeholder:text-[#6b6990] focus:outline-none focus-visible:border-[#5a3fd6] focus-visible:ring-2 focus-visible:ring-[#5a3fd6]" />
              <button type="submit" aria-disabled={state.busy} className="min-h-12 shrink-0 rounded-full bg-[#1b1938] px-6 text-[16px] font-bold text-white transition-[transform,background-color] hover:bg-[#3a3570] active:scale-[0.97] aria-disabled:cursor-wait aria-disabled:opacity-70">Say it</button>
            </div>
            <p id="pushback-note" className="px-1 pt-2 text-[14px] leading-snug text-[#55537a]">A real AI replies. What you write is sent to it through a guest account.</p>
          </form>
        )}
      </div>
    </div>
  );
}
