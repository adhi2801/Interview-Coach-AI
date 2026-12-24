// frontend/src/pages/landing/FeatureTabs.jsx
//
// Auto-advancing feature tabs with a progress rail (pauses on hover/focus),
// each paired with a live mini-demo of the real product surface. Only the
// active demo runs; the progress bar is a CSS transform animation.

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import { BrainCircuit, CheckCircle2, Code2, Mic, Network, XCircle } from "lucide-react";
import { COMPANY_SIM_DATA, DEMO_KEYS } from "./content";
import { cn } from "../../lib/utils";
import { ease } from "../../lib/motion";
import { useProblemCount } from "./liveCounts";
import StudyPath from "./StudyPath";

const DURATION = 7000;

const TABS = [
  {
    id: "adaptive",
    tone: "from-[#5a3fd6] to-[#8a3fc4]",
    icon: BrainCircuit,
    label: "Adaptive interviewer",
    title: "Questions in their style.",
    body: "Seven company profiles and four interviewer personas shape every question. Scenarios are generated fresh for your role and rating, never a list you can memorise.",
    tags: ["7 company profiles", "4 personas", "Matched to your rating"],
  },
  {
    id: "coding",
    tone: "from-[#1f4fc9] to-[#2a2f9e]",
    icon: Code2,
    label: "Live coding",
    title: "Real code. Real tests.",
    body: "Python, JavaScript, Java or C++ in a full editor. Run against sample cases, then submit against hidden tests in a sandbox. Hints nudge without writing code for you.",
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
  const running = inView && !paused && wide;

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
              {on && wide && (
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
      <div role="tabpanel" className={cn("relative mt-2 min-h-[560px] overflow-hidden rounded-2xl bg-linear-to-br lg:mt-0 lg:rounded-t-none", tab.tone)}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab.id}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.45, ease: ease.expo }}
            className={cn("grid grid-cols-1 lg:min-h-[560px]", tab.id === "graph" ? "lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.4fr)]" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]")}
          >
            <div className="flex flex-col justify-between p-6 sm:p-9 lg:p-12">
              <div>
                <h3 className="text-balance font-headline text-[38px] font-extrabold leading-[0.98] tracking-[-0.035em] text-white sm:text-[52px]">{tab.title}</h3>
                <p className="mt-5 max-w-[44ch] text-[17px] leading-relaxed text-white/90 sm:text-[19px]">{tab.body}</p>
              </div>
              <ul className="mt-8 grid gap-2 text-[16px] font-medium text-white">
                {tab.tags.map((tag) => <li key={tag} className="flex items-center gap-2.5"><CheckCircle2 size={17} aria-hidden="true" className="text-[#ffe14d]" />{tag.replace("{problems}", problems)}</li>)}
              </ul>
            </div>
            <div className="relative p-4 pt-0 sm:p-9 sm:pt-0 lg:p-10 lg:pl-0">
              {tab.id === "adaptive" && <AdaptiveDemo />}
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

/* --------------------------------------------------------------- demos */

function useTicker(stepMs, steps) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((x) => (x + 1) % steps), stepMs);
    return () => clearInterval(id);
  }, [stepMs, steps]);
  return n;
}

function AdaptiveDemo() {
  const n = useTicker(1700, DEMO_KEYS.length);
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {DEMO_KEYS.map((k, i) => (
          <span key={k} className={cn("rounded-full border px-3 py-1 text-[14px] transition-colors duration-300", i === n ? "border-white bg-white text-[#1b1938]" : "border-white/30 text-white")}>{k}</span>
        ))}
      </div>
      {/* Every scenario shares one cell, so the panel keeps the tallest one's
          height and the page below never moves. */}
      <div className="grid flex-1 rounded-xl bg-[#130c36] p-6 shadow-[0_24px_60px_-24px_rgb(4_0_30/0.8)] sm:p-9">
        {DEMO_KEYS.map((k, i) => {
          const sim = COMPANY_SIM_DATA[k];
          const on = i === n;
          return (
            <div key={k} aria-hidden={!on} className={cn("col-start-1 row-start-1 flex flex-col justify-center transition-[opacity,transform,visibility] duration-300", on ? "delay-200" : "invisible translate-x-3 opacity-0")}>
              <p className="text-[14px] text-[#cdc9ec]">{sim.role.replace(" · ", ", ")}, {sim.persona}</p>
              <p className="mt-3 text-[16px] leading-relaxed text-[#e3dffb]">{sim.context}</p>
              <p className="mt-6 text-balance font-headline text-[24px] font-bold leading-[1.15] tracking-[-0.02em] text-white sm:text-[32px]">{sim.ask}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const CODE = [
  "def two_sum(nums, target):",
  "    seen = {}",
  "    for i, n in enumerate(nums):",
  "        if target - n in seen:",
  "            return [seen[target - n], i]",
  "        seen[n] = i",
];
const TESTS = ["[2,7,11,15], 9", "[3,2,4], 6", "[3,3], 6", "hidden #1", "hidden #2"];

function CodeDemo() {
  const n = useTicker(260, CODE.length + TESTS.length + 8);
  const lines = Math.min(CODE.length, n);
  const tests = Math.max(0, Math.min(TESTS.length, n - CODE.length - 1));
  return (
    <div className="flex h-full flex-col gap-3 font-mono text-[14px]">
      <div className="flex-1 rounded-xl bg-[#130c36] shadow-[0_24px_60px_-24px_rgb(4_0_30/0.8)]">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-1.5 text-[13px] text-[#cdc9ec]">
          <span>solution.py</span><span className="text-emerald-300/80">Python 3.11</span>
        </div>
        <pre className="p-3 leading-[1.75] text-white/80">
          {CODE.map((l, i) => (
            <div key={i} className={cn(i >= lines && "invisible")}><span className="mr-3 inline-block w-4 text-right text-white/50">{i + 1}</span>{l}</div>
          ))}
        </pre>
      </div>
      <div className="rounded-xl bg-[#130c36] shadow-[0_24px_60px_-24px_rgb(4_0_30/0.8)] p-3">
        <div className="mb-2 flex justify-between text-[14px] text-[#cdc9ec]">
          <span>Tests</span><span className="tabular-nums">{tests}/{TESTS.length} passed</span>
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {TESTS.map((t, i) => (
            <div key={t} className={cn("flex items-center gap-2 transition-colors duration-300", i < tests ? "text-emerald-300" : "text-white/55")}>
              {i < tests ? <CheckCircle2 size={12} /> : <XCircle size={12} className="opacity-40" />} {t}
            </div>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-[#cdc9ec]">Complexity estimate: <span className="text-white/80">O(n) time · O(n) space</span></p>
      </div>
    </div>
  );
}

const TRANSCRIPT = "So, um, I'd start by clarifying the read to write ratio, and then, like, pick a partitioning key that keeps hot users spread across shards.";

function VoiceDemo() {
  const n = useTicker(120, 150);
  const chars = Math.min(TRANSCRIPT.length, Math.round(n * 1.6));
  const shown = TRANSCRIPT.slice(0, chars);
  const fillers = (shown.match(/\b(um|like)\b/g) || []).length;
  const wpm = Math.round(96 + Math.min(1, chars / TRANSCRIPT.length) * 38);
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex h-24 items-center justify-center gap-[3px] rounded-xl bg-[#130c36] shadow-[0_24px_60px_-24px_rgb(4_0_30/0.8)]" aria-hidden="true">
        {Array.from({ length: 44 }).map((_, i) => (
          <span key={i} className="voice-bar w-[3px] rounded-full bg-indigo-400/80" style={{ animationDelay: `${(i * 131) % 1000}ms` }} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[["Pace", `${wpm}`, "wpm"], ["Fillers", `${fillers}`, ""], ["Words", `${shown.split(/\s+/).filter(Boolean).length}`, ""]].map(([k, v, u]) => (
          <div key={k} className="rounded-xl bg-[#130c36] shadow-[0_24px_60px_-24px_rgb(4_0_30/0.8)] px-3 py-2">
            <p className="text-[13px] text-[#cdc9ec]">{k}</p>
            <p className="text-lg font-semibold tabular-nums text-white">{v}<span className="ml-1 text-[13px] font-normal text-[#cdc9ec]">{u}</span></p>
          </div>
        ))}
      </div>
      <p className="flex-1 rounded-xl bg-[#130c36] shadow-[0_24px_60px_-24px_rgb(4_0_30/0.8)] p-3 text-[17px] leading-relaxed text-white">
        {shown.split(/(\bum\b|\blike\b)/g).map((part, i) =>
          /^(um|like)$/.test(part) ? <mark key={i} className="bg-[#ffe14d] px-0.5 text-[#1b1938]">{part}</mark> : <span key={i}>{part}</span>
        )}
        <span className="invisible">{TRANSCRIPT.slice(chars)}</span>
      </p>
    </div>
  );
}
