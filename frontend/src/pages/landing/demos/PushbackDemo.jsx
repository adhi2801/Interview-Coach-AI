// frontend/src/pages/landing/demos/PushbackDemo.jsx
//
// The interviewer tab: pick a company, read its question, give one of three
// answers, and have the exact words you leaned on questioned.

import React, { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { cn } from "../../../lib/utils";
import { ease } from "../../../lib/motion";
import { COMPANY_SIM_DATA, DEMO_KEYS } from "../content";
import { PUSHBACK } from "./pushback";

const NAMES = { google: "Google", meta: "Meta", amazon: "Amazon", microsoft: "Microsoft", apple: "Apple", netflix: "Netflix", startup: "A startup" };

function Said({ say, hit }) {
  const at = say.indexOf(hit);
  return (
    <>
      {say.slice(0, at)}
      <motion.mark initial={{ backgroundSize: "0% 100%" }} animate={{ backgroundSize: "100% 100%" }} transition={{ delay: 0.35, duration: 0.4, ease: ease.expo }}
        className="bg-transparent bg-linear-to-r from-[#ffe14d] to-[#ffe14d] bg-no-repeat text-[#1b1938]">{hit}</motion.mark>
      {say.slice(at + hit.length)}
    </>
  );
}

export default function PushbackDemo() {
  const [company, setCompany] = useState("meta");
  const [answer, setAnswer] = useState(null);
  const reply = useRef(null);
  const sim = COMPANY_SIM_DATA[company];
  const options = PUSHBACK[company];
  const chosen = answer === null ? null : options[answer];

  // The button that was pressed is gone, so focus moves to what it produced.
  useEffect(() => { if (answer !== null) reply.current?.focus({ preventScroll: true }); }, [answer]);

  return (
    <div className="flex h-full flex-col">
      <div role="group" aria-label="Company" className="flex flex-wrap gap-2">
        {DEMO_KEYS.map((k) => (
          <button key={k} type="button" aria-pressed={k === company} onClick={() => { setCompany(k); setAnswer(null); }}
            className={cn("min-h-11 rounded-lg px-3.5 text-[15px] font-semibold transition-colors", k === company ? "bg-[#ffe14d] text-[#1b1938]" : "bg-[#0d0926]/45 text-white hover:bg-[#0d0926]/75")}>
            {NAMES[k]}
          </button>
        ))}
      </div>

      <div className="mt-6 flex flex-1 flex-col">
        <p className="text-[16px] leading-relaxed text-white/90">{sim.context}</p>
        <p className="mt-3 text-balance font-headline text-[23px] font-bold leading-[1.16] tracking-[-0.02em] text-white sm:text-[28px]">{sim.ask}</p>

        {!chosen ? (
          <div className="mt-6 grid gap-2.5" role="group" aria-label="Your answer">
            <p className="text-[16px] font-medium text-white">What do you say?</p>
            {options.map((o, i) => (
              <button key={o.say} type="button" onClick={() => setAnswer(i)}
                className="group min-h-14 rounded-lg bg-[#f4f5fb] px-5 py-3.5 text-left [font-family:var(--script)] text-[19px] leading-snug text-[#1b1938] transition-transform duration-200 hover:translate-x-1.5 active:scale-[0.99]">
                {o.say}
              </button>
            ))}
          </div>
        ) : (
          <div key={`${company}-${answer}`} ref={reply} tabIndex={-1} className="mt-5 flex flex-1 flex-col outline-none">
            <p className="self-end rounded-lg bg-[#f4f5fb] px-5 py-3.5 [font-family:var(--script)] text-[19px] leading-snug text-[#1b1938] sm:max-w-[85%] sm:text-[21px]"><Said {...chosen} /></p>
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.75, duration: 0.45, ease: ease.expo }} className="mt-4 rounded-xl bg-[#0f0a2c] p-6 shadow-[0_30px_70px_-28px_rgb(4_0_30/0.9)] sm:p-7">
              <p className="text-[15px] text-[#cdc9ec]">{sim.persona} interviewer</p>
              <p className="mt-2 text-balance font-headline text-[24px] font-extrabold leading-[1.12] tracking-[-0.025em] text-white sm:text-[31px]">{chosen.back}</p>
            </motion.div>
            <button type="button" onClick={() => setAnswer(null)} className="mt-2 min-h-11 self-start text-[16px] font-semibold text-white underline decoration-white/40 decoration-2 underline-offset-4 hover:decoration-white">Try a different answer</button>
          </div>
        )}
        {!chosen && <p className="mt-auto pt-5 text-[15px] leading-snug text-white/85">These answers and replies were written for this page. In the app you answer in your own words, and the follow-up is written from what you said.</p>}
      </div>
    </div>
  );
}
