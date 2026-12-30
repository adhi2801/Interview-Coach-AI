// Study plan for one topic, as a side sheet: the prerequisite chain in the
// order to learn it, each step's real status, and — when a company is set —
// how much that company weighs it. Opened from the overview's gap list and
// the interview debrief.

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, X } from "lucide-react";
import api, { hasSession } from "../lib/api";
import { useTransitionNavigate } from "../lib/navigation";
import { humanize } from "./knowledge/graph";
import { StatusMark } from "./knowledge/TopicMap";

const STATUS_WORDS = { passed: "Shown in your answers", gap: "Gap in your answers", locked: "Locked" };

function relevance(weight, company) {
  if (!company || weight == null) return null;
  const name = company.charAt(0).toUpperCase() + company.slice(1);
  if (weight >= 1.6) return { text: `Weighed heavily at ${name}`, tone: "text-[#8a3a12]" };
  if (weight >= 1.3) return { text: `Matters at ${name}`, tone: "text-[#5a3fd6]" };
  return null;
}

// `inRoom`: opened during an interview, so a drill gets its own tab and the
// interview stays where it is.
export default function StudyPlan({ topicName, company, onClose, inRoom = false }) {
  const navigate = useTransitionNavigate();
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState("");
  const [statuses, setStatuses] = useState(null); // null = unknown, never "all unattempted"
  const closeRef = useRef(null);
  const titleId = `study-plan-${topicName}`;

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const previousFocus = document.activeElement;
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [onClose]);

  const load = () => {
    setError("");
    setPlan(null);
    api.get(`/study-plan/${encodeURIComponent(topicName)}`, { params: { company } })
      .then((res) => {
        if (!res.data?.steps?.length) throw new Error("This topic has no study plan yet.");
        setPlan(res.data);
      })
      .catch((err) => setError(err.message || "Couldn't load the study plan."));
  };
  useEffect(load, [topicName, company]);

  useEffect(() => {
    if (!hasSession()) return;
    api.get("/topics/status")
      .then((res) => setStatuses(Object.fromEntries((res.data?.topics || []).map((t) => [t.name, t.status]))))
      .catch(() => setStatuses(null));
  }, []);

  return (
    <div className="fixed inset-0 z-[1000] flex justify-end" onClick={onClose}>
      <motion.div aria-hidden="true" className="absolute inset-0 bg-[#0d0926]/70"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
      <motion.section
        role="dialog" aria-modal="true" aria-labelledby={titleId}
        initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative flex h-full w-full max-w-[34rem] flex-col on-desk sheet-face [border-radius:0] shadow-[-30px_0_80px_rgb(4_0_30/0.6)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-[#1b1938]/15 px-6 py-7 md:px-9">
          <div className="min-w-0">
            <p className="text-[15px] text-[#55537a]">Study plan</p>
            <h2 id={titleId} className="mt-1 font-headline text-[42px] font-extrabold leading-[0.98] tracking-[-0.03em] text-[#1b1938]">{humanize(topicName)}</h2>
            {plan && (
              <p className="mt-2 text-[16px] text-[#55537a]">
                {plan.steps.length === 1 ? "No prerequisites: start here." : `${plan.steps.length} steps, foundations first.`}
              </p>
            )}
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close study plan"
            className="shrink-0 p-1.5 text-[#55537a] hover:text-[#1b1938] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#5a3fd6]">
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-7 md:px-9" data-lenis-prevent>
          {error ? (
            <div>
              <p className="text-[17px] text-[#55537a]">{error}</p>
              <button type="button" onClick={load} className="mt-4 rounded-full border border-[#1b1938]/35 px-4 py-2 text-[15px] text-[#1b1938] hover:bg-[#1b1938]/[0.07]">
                Try again
              </button>
            </div>
          ) : !plan ? (
            <div aria-busy="true" aria-label="Loading the study plan" className="space-y-4">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse bg-[#1b1938]/[0.07]" />)}
            </div>
          ) : (
            <ol>
              {plan.steps.map((step, i) => {
                const last = i === plan.steps.length - 1;
                const status = statuses?.[step.name];
                const weight = relevance(step.company_relevance, company);
                return (
                  <li key={step.name} className="relative flex gap-4 pb-7 last:pb-0">
                    {!last && <span aria-hidden="true" className="absolute left-[15px] top-9 bottom-0 w-px bg-[#1b1938]/[0.07]" />}
                    <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full border text-[14px] ${
                      last ? "border-[#1b1938] bg-[#1b1938] text-white" : "border-[#1b1938]/35 bg-[#f4f5fb] text-[#55537a]"}`}>
                      {i + 1}
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <h3 className={`flex items-center gap-2 font-headline text-[21px] font-bold ${last ? "bg-[#ffe14d] px-2" : ""}`}>
                        {status && <StatusMark status={status} />}
                        {humanize(step.name)}
                      </h3>
                      {step.description && <p className="mt-1 text-[17px] leading-relaxed text-[#1b1938]">{step.description}</p>}
                      <p className="mt-1.5 flex flex-wrap gap-x-3 text-[15px] text-[#55537a]">
                        {step.difficulty != null && <span>Level {step.difficulty} of 10</span>}
                        {status && STATUS_WORDS[status] && <span>{STATUS_WORDS[status]}</span>}
                        {weight && <span className={weight.tone}>{weight.text}</span>}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-[#1b1938]/15 px-6 py-4 md:px-8">
          <button type="button" onClick={() => { onClose(); navigate(`/study-plan?topic=${encodeURIComponent(topicName)}`); }}
            className="flex items-center gap-1.5 text-[16px] text-[#5a3fd6] hover:text-[#1b1938]">
            See it on the knowledge graph <ArrowUpRight size={14} aria-hidden="true" />
          </button>
          <a href={`/drill/${encodeURIComponent(topicName)}${inRoom ? "?from=interview" : ""}`}
            {...(inRoom ? { target: "_blank", rel: "noopener" } : { onClick: (e) => { e.preventDefault(); onClose(); navigate(`/drill/${encodeURIComponent(topicName)}`); } })}
            className="shrink-0 rounded-full bg-[#1b1938] px-5 py-2.5 text-[16px] font-medium text-white hover:bg-[#3a3570]">
            5-minute drill{inRoom && <span className="sr-only"> (opens in a new tab)</span>}
          </a>
        </footer>
      </motion.section>
    </div>
  );
}
