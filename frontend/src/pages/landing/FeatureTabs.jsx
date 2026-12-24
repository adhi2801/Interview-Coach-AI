// frontend/src/pages/landing/FeatureTabs.jsx
//
// Four feature tabs, each one something the visitor does: answer and be
// pushed back on, fix and run real Python, speak and be counted, trace a gap.
// The tabs advance by themselves until the first click or key press, then
// never again: nobody's work is taken away by a timer.

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { BrainCircuit, CheckCircle2, Code2, Mic, Network } from "lucide-react";
import { cn } from "../../lib/utils";
import { ease } from "../../lib/motion";
import { useProblemCount } from "./liveCounts";
import StudyPath from "./StudyPath";
import CodeDemo from "./demos/CodeDemo";
import PushbackDemo from "./demos/PushbackDemo";
import VoiceDemo from "./demos/VoiceDemo";

const DURATION = 7000;

const TABS = [
  {
    id: "adaptive",
    tone: "from-[#5a3fd6] to-[#8a3fc4]",
    icon: BrainCircuit,
    label: "Adaptive interviewer",
    title: "Say something. It pushes back.",
    body: "Seven company profiles and four interviewer personas shape the questions. Scenarios are generated for your role and rating, not read from a list you can memorise.",
    tags: ["7 company profiles", "4 personas", "Matched to your rating"],
  },
  {
    id: "coding",
    tone: "from-[#1f4fc9] to-[#2a2f9e]",
    icon: Code2,
    label: "Live coding",
    title: "This code has a bug. Run it.",
    body: "It passes the samples and still gets you rejected. In the app you write Python, JavaScript, Java or C++ in a full editor, against hidden tests, with hints that nudge without writing the code.",
    tags: ["{problems} problems", "4 languages", "Hidden tests"],
  },
  {
    id: "voice",
    tone: "from-[#a8327f] to-[#6a2fa8]",
    icon: Mic,
    label: "Voice coaching",
    title: "Hear how you actually sound.",
    body: "Answer out loud. When you stop recording, you get a transcript, your speaking pace, and every um, like and basically counted.",
    tags: ["Transcript", "Pace & fillers", "Replays"],
  },
  {
    id: "graph",
    tone: "from-[#0b6b6f] to-[#1b4aa0]",
    icon: Network,
    label: "Knowledge graph",
    title: "Know exactly what to study next.",
    body: "Miss a topic and you see everything it builds on, down to the one to start with. Gaps that matter more to your target company are marked more urgent.",
    tags: ["93 connected topics", "The same graph the app uses", "Try it: pick another topic"],
  },
];

export default function FeatureTabs() {
  const ref = useRef(null);
  const inView = useInView(ref, { amount: 0.35 });
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [touched, setTouched] = useState(false);
  // Auto-advance only where the panel sits beside the tabs at a fixed
  // height. On phones each panel is a different height, so advancing on a
  // timer would shift the page under your thumb; there you tap instead.
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  const running = inView && !paused && !touched && wide;

  useEffect(() => {
    if (!running) return undefined;
    const t = setTimeout(() => setActive((a) => (a + 1) % TABS.length), DURATION);
    return () => clearTimeout(t);
  }, [active, running]);

  const tab = TABS[active];
  const problems = useProblemCount();

  return (
    <div
      ref={ref}
      className="mt-12 md:mt-16"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onClickCapture={() => setTouched(true)}
      onKeyDownCapture={(e) => { if (e.key !== "Tab") setTouched(true); }}
    >
      {/* Folder tabs along the top edge of the panel. */}
      <div role="tablist" aria-label="Features" className="grid grid-cols-2 gap-1.5 lg:grid-cols-4">
        {TABS.map((t, i) => {
          const on = i === active;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              onClick={() => setActive(i)}
              className={cn(
                "relative flex items-center gap-2.5 overflow-hidden rounded-xl px-4 py-4 text-left text-[15px] font-semibold transition-colors sm:text-[17px] lg:rounded-b-none lg:px-6 lg:py-5",
                on ? "bg-[#f4f5fb] text-[#1b1938]" : "bg-white/10 text-[#e3dffb] hover:bg-white/20"
              )}
            >
              <t.icon size={19} aria-hidden="true" className="shrink-0" />
              {t.label}
              {on && wide && !touched && (
                <span aria-hidden="true" className="absolute bottom-0 left-0 h-1 w-full overflow-hidden bg-[#1b1938]/10">
                  <span
                    key={`${active}-${running}`}
                    className="tab-progress block h-full origin-left bg-[#5a3fd6]"
                    style={{ animationDuration: `${DURATION}ms`, animationPlayState: running ? "running" : "paused" }}
                  />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Panel */}
      <div role="tabpanel" className={cn("relative mt-2 min-h-[640px] overflow-hidden lg:min-h-[760px] xl:min-h-[700px] rounded-2xl bg-linear-to-br lg:mt-0 lg:rounded-t-none", tab.tone)}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.45, ease: ease.expo }}
            className={cn("grid grid-cols-1 lg:min-h-[760px] xl:min-h-[700px]", ["graph", "adaptive"].includes(tab.id) ? "lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.4fr)]" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]")}
          >
            <div className="flex flex-col justify-between p-6 sm:p-9 lg:p-12">
              <div>
                <h3 className="text-balance font-headline text-[38px] font-extrabold leading-[0.98] tracking-[-0.035em] text-white sm:text-[46px]">{tab.title}</h3>
                <p className="mt-5 max-w-[44ch] text-[17px] leading-relaxed text-white/90 sm:text-[19px]">{tab.body}</p>
              </div>
              <ul className="mt-8 grid gap-2 text-[16px] font-medium text-white">
                {tab.tags.map((tag) => <li key={tag} className="flex items-center gap-2.5"><CheckCircle2 size={17} aria-hidden="true" className="text-[#ffe14d]" />{tag.replace("{problems}", problems)}</li>)}
              </ul>
            </div>
            <div className="relative p-4 pt-0 sm:p-9 sm:pt-0 lg:p-10 lg:pl-0">
              {tab.id === "adaptive" && <PushbackDemo />}
              {tab.id === "coding" && <CodeDemo />}
              {tab.id === "voice" && <VoiceDemo />}
              {tab.id === "graph" && <StudyPath />}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
