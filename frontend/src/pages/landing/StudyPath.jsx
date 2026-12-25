// frontend/src/pages/landing/StudyPath.jsx
//
// The Features panel for the knowledge graph. Pick the topic you got wrong
// and the real prerequisite graph answers: links run down from the gap to
// what it rests on, then the study order is numbered from the bottom up.
// Below, all 93 topics as marks, so you can see how few of them matter.

import React, { useState } from "react";
import { motion } from "motion/react";
import { cn } from "../../lib/utils";
import { ease } from "../../lib/motion";
import { KNOWLEDGE_CATEGORIES, TOTAL_KG_NODES } from "./content";
import { layoutPath } from "./topicGraph";

const MISSED = ["Sharding", "Consensus", "Transformers", "Dynamic Programming", "Rate Limiting"];
const ALL = KNOWLEDGE_CATEGORIES.flatMap((c) => c.nodes.map((n) => n.name));
const ROW = 0.32; // seconds for the trace to run down one row

export default function StudyPath() {
  const [topic, setTopic] = useState(MISSED[0]);
  const { nodes, links, rows } = layoutPath(topic);
  const inPath = new Set(nodes.map((n) => n.name));
  const traced = (rows - 1) * ROW + 0.35;

  return (
    <div className="flex flex-col lg:h-[clamp(24rem,calc(100svh-18rem),30rem)]">
      <p id="missed-label" className="text-[16px] font-medium text-white">Say you got this one wrong:</p>
      <div role="group" aria-labelledby="missed-label" className="mt-3 flex flex-wrap gap-2">
        {MISSED.map((t) => (
          <button key={t} type="button" aria-pressed={t === topic} onClick={() => setTopic(t)}
            className={cn("rounded-lg px-3.5 py-2.5 text-[15px] font-semibold transition-colors", t === topic ? "bg-[#ffe14d] text-[#1b1938]" : "bg-white/10 text-white hover:bg-white/20")}>
            {t}
          </button>
        ))}
      </div>

      <div key={topic} className="relative mt-4 min-h-[400px] flex-1 lg:min-h-0">
        {/* Uncovered from the top, so the trace runs down from the gap. */}
        <motion.svg initial={{ clipPath: "inset(0% -10% 100% -10%)" }} animate={{ clipPath: "inset(0% -10% 0% -10%)" }} transition={{ duration: (rows - 1) * ROW + 0.2, ease: "linear" }}
          viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible">
          {links.map(({ from, to }) => {
            // Links that skip a row bow outwards, around the topics between.
            const skip = to.row - from.row - 1;
            const bow = skip ? (to.x + from.x < 100 ? -22 : 22) : 0;
            const mid = (from.y + to.y) / 2;
            return (
              <path key={from.name + to.name} d={`M${from.x} ${from.y} C ${from.x + bow} ${mid}, ${to.x + bow} ${mid}, ${to.x} ${to.y}`}
                fill="none" stroke="#ffe14d" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            );
          })}
        </motion.svg>
        <ol aria-label={`What to study for ${topic}, in order`}>
          {nodes.map((n) => {
            const gap = n.row === 0;
            return (
              <li key={n.name} className="absolute w-max max-w-[44%] -translate-x-1/2 -translate-y-1/2 sm:max-w-none" style={{ left: `${n.x}%`, top: `${n.y}%` }}>
                <motion.button type="button" onClick={() => setTopic(n.name)} aria-label={`${n.order}. ${n.name}`} initial={gap ? false : { opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: n.row * ROW, duration: 0.35, ease: ease.expo }}
                  className={cn("relative flex items-center rounded-lg px-2.5 py-2 hover:brightness-95 font-headline font-bold leading-[1.1] text-[#1b1938] shadow-[0_14px_30px_-12px_rgb(4_0_30/0.8)] sm:gap-3 sm:p-2 sm:pr-5", gap ? "bg-[#ffe14d] text-[17px] sm:text-[24px]" : "bg-[#f4f5fb] text-[15px] sm:text-[19px]")}>
                  <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: traced + n.order * 0.12, type: "spring", stiffness: 420, damping: 22 }}
                    className={cn("absolute -left-2.5 -top-3 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-[#1b1938] text-[14px] tabular-nums text-white sm:static", gap ? "sm:h-11 sm:w-11 sm:text-[21px]" : "sm:h-9 sm:w-9 sm:text-[17px]")}>
                    {n.order}
                  </motion.span>
                  {n.name}
                </motion.button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="mt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end lg:gap-10">
        <div aria-hidden="true" className="flex h-7 items-end gap-[2px]">
          {ALL.map((t) => <span key={t} className={cn("flex-1 rounded-[1px] transition-all duration-500", inPath.has(t) ? "h-full bg-[#ffe14d]" : "h-2.5 bg-white/35")} />)}
        </div>
        <p aria-live="polite" className="mt-3 text-[17px] text-white sm:text-[19px] lg:mt-0">
          <strong className="font-bold">{nodes.length === 1 ? "Nothing comes before this one." : `${nodes.length} topics, in this order.`}</strong> The other {TOTAL_KG_NODES - nodes.length} can wait. Press any topic to trace it.
        </p>
      </div>
    </div>
  );
}
