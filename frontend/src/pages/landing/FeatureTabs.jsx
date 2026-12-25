// frontend/src/pages/landing/FeatureTabs.jsx
//
// Four parts of the product, each one working: talk to the interviewer, run
// real Python, speak and be counted, trace a gap. The panel is the product at
// full width, not a slide about it, and nothing changes by itself.

import React, { useRef, useState } from "react";
import { BrainCircuit, Code2, Mic, Network } from "lucide-react";
import { cn } from "../../lib/utils";
import { useProblemCount } from "./liveCounts";
import StudyPath from "./StudyPath";
import CodeDemo from "./demos/CodeDemo";
import PushbackDemo from "./demos/PushbackDemo";
import VoiceDemo from "./demos/VoiceDemo";

const TABS = [
  {
    id: "adaptive", icon: BrainCircuit, label: "Adaptive interviewer", Panel: PushbackDemo,
    title: "Say something. It pushes back.",
    body: "Seven company profiles and four personas shape the questions, and each follow-up is written from your answer.",
  },
  {
    id: "coding", icon: Code2, label: "Live coding", Panel: CodeDemo,
    title: "This code has a bug. Fix it.",
    body: "In the app: {problems} problems in Python, JavaScript, Java or C++, with hidden tests and hints that don't write the code.",
  },
  {
    id: "voice", icon: Mic, label: "Voice coaching", Panel: VoiceDemo,
    title: "Hear how you actually sound.",
    body: "In the app you can answer every question out loud, and get your transcript, pace and fillers back.",
  },
  {
    id: "graph", icon: Network, label: "Knowledge graph", Panel: StudyPath,
    title: "Know exactly what to study next.",
    body: "The app finds the topic you missed in your answer, then traces what it rests on. This is the same graph.",
  },
];

export default function FeatureTabs() {
  const [active, setActive] = useState(0);
  const [opened, setOpened] = useState(false);
  const list = useRef(null);
  const problems = useProblemCount();
  const { id, title, body, Panel } = TABS[active];

  const open = (i) => { setActive(i); setOpened(true); };
  function onKeyDown(e) {
    const to = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const i = (to + TABS.length) % TABS.length;
    open(i);
    list.current.children[i].focus();
  }

  return (
    <div className="mt-10 md:mt-12">
      <div ref={list} role="tablist" aria-label="Features" onKeyDown={onKeyDown} className="grid grid-cols-2 gap-1.5 lg:grid-cols-4">
        {TABS.map((t, i) => {
          const on = i === active;
          return (
            <button key={t.id} id={`feature-${t.id}`} type="button" role="tab" aria-selected={on} aria-controls="feature-panel" tabIndex={on ? 0 : -1} onClick={() => open(i)}
              className={cn("flex items-center gap-2.5 rounded-xl px-4 py-3.5 text-left text-[15px] font-semibold transition-colors sm:text-[17px] lg:rounded-b-none lg:px-6 lg:py-4",
                on ? "bg-[#2b2166] text-white" : "bg-white/[0.06] text-[#e3dffb] hover:bg-white/15")}>
              <t.icon size={19} aria-hidden="true" className={cn("shrink-0", on && "text-[#ffe14d]")} />
              {t.label}
            </button>
          );
        })}
      </div>

      <div id="feature-panel" role="tabpanel" aria-labelledby={`feature-${id}`} className="mt-2 rounded-2xl bg-[#2b2166] p-5 sm:p-8 lg:mt-0 lg:rounded-tl-none lg:p-9">
        <div className="mb-6 grid gap-x-12 gap-y-2 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-baseline">
          <h3 className="font-headline text-[29px] font-extrabold leading-[1.02] tracking-[-0.035em] text-white sm:text-[34px]">{title}</h3>
          <p className="max-w-[68ch] text-pretty text-[16px] leading-relaxed text-[#e3dffb] lg:justify-self-end">{body.replace("{problems}", problems)}</p>
        </div>
        <Panel key={id} {...(id === "coding" && { runNow: opened })} />
      </div>
    </div>
  );
}
