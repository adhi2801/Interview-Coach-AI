// frontend/src/pages/landing/LowerSections.jsx
//
// The second half of the landing page. Every section here is driven by
// scroll position rather than one-shot entrances, so it moves in both
// directions and never sits still:
//   How        — a rail draws across the three steps; each step runs a
//                small live preview of that stage of the product
//   Graph      — topics get "diagnosed" one by one as you scroll; tallies
//                count with them and a gap is traced back to its roots
//   Stack      — the real architecture as a diagram whose wires draw with
//                scroll, with requests travelling along them
//   BuildLog   — an incident log with a progress rail
//   Prompts    — sample questions drifting with scroll velocity
//   FinalCta / Footer — a closing headline and a wordmark that fills in

import React, { useMemo, useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import DotField from "../../components/fx/DotField";
import SplitReveal from "../../components/fx/SplitReveal";
import LogoMark from "../../components/app/LogoMark";
import Reveal from "../../components/fx/Reveal";
import Magnetic from "../../components/fx/Magnetic";
import { VelocityMarquee } from "../../components/fx/Effects";
import { scrollToTarget } from "../../components/fx/SmoothScroll";
import { cn } from "../../lib/utils";
import { Band, HEADLINE, WIDE } from "./blueprint";
import { ARCHITECTURE_CARDS, COMPANY_SIM_DATA, DEMO_KEYS, KNOWLEDGE_CATEGORIES, TOTAL_KG_NODES } from "./content";

export const GITHUB_URL = "https://github.com/adhi2801/Interview-Coach-AI";
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black";
const H2 = "mt-6 text-4xl font-semibold leading-[1.02] tracking-[-0.04em] md:text-6xl";

function useSectionProgress(ref, offset) {
  const { scrollYProgress } = useScroll({ target: ref, offset });
  return useSpring(scrollYProgress, { stiffness: 160, damping: 32, mass: 0.35, restDelta: 0.0005 });
}

/* ================================================================ How */

const ALL_NODES = KNOWLEDGE_CATEGORIES.flatMap((c) => c.nodes);

function chipClass(status, done) {
  if (!done) return "border-white/15 text-[#a49fd0]";
  if (status === "passed") return "border-emerald-300/50 bg-emerald-400/15 text-emerald-100";
  if (status === "gap") return "border-[#ffe14d] bg-[#ffe14d] font-semibold text-[#1b1938]";
  return "border-white/25 bg-white/5 text-[#cdc9ec]";
}

// A real chain from the seeded prerequisite graph (seed_topics.py):
// distributed_systems <- concurrency <- processes_and_threads.
const TRACE = [
  { name: "Distributed Systems", note: "missed in your answer", status: "gap" },
  { name: "Concurrency", note: "prerequisite", status: "locked" },
  { name: "Processes & Threads", note: "prerequisite, study this first", status: "locked" },
];

export function Graph() {
  const chipsRef = useRef(null);
  const progress = useSectionProgress(chipsRef, ["start 70%", "end 60%"]);
  const [done, setDone] = useState(0);
  useMotionValueEvent(progress, "change", (p) => {
    const n = Math.round(Math.min(1, Math.max(0, p)) * TOTAL_KG_NODES);
    setDone((x) => (x === n ? x : n));
  });
  const tally = useMemo(() => {
    const t = { passed: 0, gap: 0, locked: 0 };
    ALL_NODES.slice(0, done).forEach((n) => { t[n.status] += 1; });
    return t;
  }, [done]);
  const trace = useTransform(progress, [0.35, 0.95], [0, 1]);

  let idx = 0;
  return (
    <Band id="graph">
      <div className="mx-auto grid max-w-[1480px] grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="px-5 pb-10 pt-20 sm:px-8 lg:sticky lg:top-16 lg:py-14 xl:pl-12">
            <SplitReveal by="lines" className="text-balance font-headline text-[42px] font-extrabold leading-[0.96] tracking-[-0.04em] sm:text-[60px] xl:text-[68px]">
              {TOTAL_KG_NODES} topics. Every prerequisite.
            </SplitReveal>
            <p className="mt-5 max-w-[44ch] text-[18px] leading-relaxed text-[#e3dffb]">
              Each answer is tagged against the graph. Gaps trace back to what you need first, so you know where to start.
            </p>
            <div className="mt-8 grid grid-cols-3 gap-3">
              {[["Solid", tally.passed, "text-emerald-300", "bg-emerald-400"], ["Gaps", tally.gap, "text-[#ffe14d]", "bg-[#ffe14d]"], ["Not yet", tally.locked, "text-[#cdc9ec]", "bg-white/40"]].map(([k, v, c, dot]) => (
                <div key={k} className={"rounded-xl bg-white/10 px-4 py-3"}>
                  <p className={cn("font-headline text-[44px] font-extrabold leading-none tabular-nums tracking-[-0.04em]", c)}>{v}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-[14px] text-[#cdc9ec]"><span className={cn("h-1.5 w-1.5", dot)} />{k}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[14px] text-[#cdc9ec]">
              Scanned {done} of {TOTAL_KG_NODES}, example diagnostic
            </p>

            {/* Gap trace */}
            <div className="mt-8">
              <p className="text-[15px] text-[#cdc9ec]">Gap trace</p>
              <div className="relative mt-4 pl-6">
                <span aria-hidden="true" className="absolute left-[3px] top-2 h-[calc(100%-16px)] w-px bg-white/[0.08]" />
                <motion.span aria-hidden="true" style={{ scaleY: trace }} className="absolute left-[3px] top-2 h-[calc(100%-16px)] w-px origin-top bg-linear-to-b from-[#ffe14d] to-indigo-400" />
                {TRACE.map((t, i) => (
                  <TraceStep key={t.name} t={t} i={i} progress={trace} />
                ))}
              </div>
            </div>
          </div>
        </div>
        <div ref={chipsRef} className="grid grid-cols-1 content-start gap-x-8 gap-y-8 px-5 pb-20 sm:grid-cols-2 sm:px-8 lg:col-span-7 lg:py-16 xl:pr-12">
          {/* Phones: the tallies ride along with the chips. */}
          <div className="sticky top-16 z-10 flex items-center justify-between gap-3 -mx-5 border-y border-white/15 bg-[#1a1344] px-5 py-3 sm:-mx-8 sm:px-8 text-[15px] sm:col-span-2 lg:hidden">
            <span className="flex items-center gap-1.5 text-emerald-300"><span className="h-1.5 w-1.5 bg-emerald-400" />{tally.passed} solid</span>
            <span className="flex items-center gap-1.5 text-[#ffe14d]"><span className="h-1.5 w-1.5 bg-[#ffe14d]" />{tally.gap} gaps</span>
            <span className="tabular-nums text-[#cdc9ec]">{done}/{TOTAL_KG_NODES}</span>
          </div>
          {KNOWLEDGE_CATEGORIES.map((cat) => (
            <div key={cat.title}>
              <p className="mb-3 font-headline text-[19px] font-bold text-white">
                {cat.title} <span className="font-medium text-[#cdc9ec]">{cat.nodes.length}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {cat.nodes.map((n) => {
                  const d = idx++ < done;
                  return (
                    <span key={n.name} className={cn("rounded-md border px-2.5 py-1 text-[14px] transition-[color,background-color,border-color,box-shadow] duration-500", chipClass(n.status, d))}>
                      {n.name}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Band>
  );
}

function TraceStep({ t, i, progress }) {
  const opacity = useTransform(progress, [i * 0.3, i * 0.3 + 0.2], [0.25, 1]);
  const x = useTransform(progress, [i * 0.3, i * 0.3 + 0.2], [-8, 0]);
  return (
    <motion.div style={{ opacity, x }} className="relative pb-4 last:pb-0">
      <span aria-hidden="true" className={cn("absolute -left-6 top-1.5 h-[7px] w-[7px] border", t.status === "gap" ? "border-[#ffe14d] bg-[#ffe14d]" : "border-indigo-300 bg-[#1a1344]")} />
      <p className={cn("text-[18px] font-semibold tracking-[-0.01em]", t.status === "gap" ? "text-[#ffe14d]" : "text-white")}>{t.name}</p>
      <p className="text-[14px] text-[#cdc9ec]">{i === 0 ? t.note : t.note}</p>
    </motion.div>
  );
}

/* ============================================================== Stack */

// The real request paths. Coordinates for a wide and a tall layout.
const NODES = {
  web: { label: "Browser", sub: "React 19 · Vite", wide: [30, 170], tall: [110, 20] },
  api: { label: "FastAPI", sub: "sessions · scoring", wide: [390, 170], tall: [110, 250] },
  claude: { label: "Claude", sub: "questions · grading", wide: [780, 30], tall: [5, 500] },
  pg: { label: "PostgreSQL", sub: "RAG · graph · history", wide: [780, 170], tall: [125, 500] },
  judge: { label: "Judge0", sub: "sandboxed runs", wide: [780, 310], tall: [245, 500] },
};
const NW = { wide: [190, 80], tall: [140, 76] };
const NW_SMALL = [110, 76];
const EDGES = [
  { from: "web", to: "api", label: "HTTPS · JSON", lane: -16, dur: 2.2 },
  { from: "web", to: "api", label: "WebSocket · voice", lane: 16, dur: 1.6, back: true },
  { from: "api", to: "claude", dur: 2.6 },
  { from: "api", to: "pg", dur: 1.9 },
  { from: "api", to: "judge", dur: 2.4 },
];

function box(key, mode) {
  const [x, y] = NODES[key][mode];
  const [w, h] = mode === "tall" && ["claude", "pg", "judge"].includes(key) ? NW_SMALL : NW[mode];
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}

function edgePath(e, mode) {
  const a = box(e.from, mode);
  const b = box(e.to, mode);
  const lane = e.lane || 0;
  if (mode === "wide") {
    const x1 = a.x + a.w;
    const y1 = a.cy + lane;
    const x2 = b.x;
    const y2 = b.cy + lane;
    const mx = (x1 + x2) / 2;
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
  }
  const x1 = a.cx + lane;
  const y1 = a.y + a.h;
  const x2 = b.cx + lane;
  const y2 = b.y;
  const my = (y1 + y2) / 2;
  return `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`;
}

function Diagram({ mode, progress, className }) {
  const vb = mode === "wide" ? "0 0 1000 420" : "0 0 360 600";
  return (
    <svg viewBox={vb} className={className} role="img" aria-label="Architecture: the browser talks to a FastAPI backend over HTTPS and a voice WebSocket; the backend calls Claude, PostgreSQL and Judge0.">
      <defs>
        <linearGradient id={`wire-${mode}`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#a78bff" />
          <stop offset="1" stopColor="#ffb3a1" />
        </linearGradient>
      </defs>
      {EDGES.map((e, i) => {
        const d = edgePath(e, mode);
        const id = `edge-${mode}-${i}`;
        return (
          <g key={id}>
            <path d={d} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="2" />
            <Wire d={d} id={id} i={i} progress={progress} stroke={`url(#wire-${mode})`} />
            {[0, 0.5].map((off) => (
              <circle key={off} r="3.2" fill={e.back ? "#ff8a70" : "#ffe14d"}>
                <animateMotion dur={`${e.dur}s`} begin={`${off * e.dur}s`} repeatCount="indefinite" keyPoints={e.back ? "1;0" : "0;1"} keyTimes="0;1" calcMode="linear">
                  <mpath href={`#${id}`} />
                </animateMotion>
              </circle>
            ))}
            {e.label && mode === "wide" && (
              <text x={(box(e.from, mode).x + box(e.from, mode).w + box(e.to, mode).x) / 2} y={box(e.from, mode).cy + (e.lane || 0) + (e.lane < 0 ? -10 : 20)} textAnchor="middle" className="fill-[#cdc9ec] text-[14px]">{e.label}</text>
            )}
          </g>
        );
      })}
      {Object.keys(NODES).map((k) => {
        const b = box(k, mode);
        const n = NODES[k];
        const hub = k === "api";
        return (
          <g key={k}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="12" fill={hub ? "#5a3fd6" : "#231a55"} />
            {hub && <rect x={b.x - 5} y={b.y - 5} width={b.w + 10} height={b.h + 10} rx="16" fill="none" stroke="rgba(167,139,255,0.45)" className="hub-pulse" />}
            <text x={b.cx} y={b.cy - 4} textAnchor="middle" className="fill-white text-[17px] font-bold">{n.label}</text>
            <text x={b.cx} y={b.cy + 17} textAnchor="middle" className="fill-[#e3dffb] text-[13px]">
              {mode === "tall" && b.w < 130 ? n.sub.split(" · ")[0] : n.sub}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Wire({ d, id, i, progress, stroke }) {
  const pathLength = useTransform(progress, [0.05 + i * 0.07, 0.4 + i * 0.07], [0, 1]);
  return <motion.path id={id} d={d} fill="none" stroke={stroke} strokeWidth="2.5" style={{ pathLength }} />;
}

export function Stack() {
  const ref = useRef(null);
  const progress = useSectionProgress(ref, ["start 85%", "end 40%"]);
  return (
    <>
      <Band id="stack" tone="film">
        <div ref={ref} className={cn(WIDE, "py-14 md:py-20")}>
          <Diagram mode="wide" progress={progress} className="hidden w-full md:block" />
          <Diagram mode="tall" progress={progress} className="mx-auto block w-full max-w-[420px] md:hidden" />
          <p className="mt-4 text-center text-[16px] text-[#cdc9ec]">These are the real request paths. The moving dots are only an illustration.</p>
        </div>
      </Band>
      <Band tone="paper">
        <div className={cn(WIDE, "py-20 md:py-28")}>
          <SplitReveal by="lines" className={HEADLINE}>What each part does.</SplitReveal>
          <Reveal className="mt-14 grid gap-x-14 gap-y-11 md:grid-cols-2 xl:grid-cols-3">
            {ARCHITECTURE_CARDS.map((a) => (
              <div key={a.title} data-reveal>
                <h3 className="font-headline text-[25px] font-bold leading-tight tracking-[-0.025em]">{a.title}</h3>
                <p className="mt-2.5 text-[18px] leading-relaxed text-[#55537a]">{a.desc}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </Band>
    </>
  );
}

/* =========================================================== Build log */

const BUILD_NOTES = [
  { title: "Ephemeral disk killed the RAG store", body: "Railway wipes local disk on every redeploy, so the disk-based ChromaDB store kept losing its embeddings.", fix: "Cosine similarity computed in-process against PostgreSQL" },
  { title: "A silent WPM inflation bug", body: "The coach compounded word counts on every debounced chunk instead of replacing them, so reported pace climbed past 560 WPM the longer you typed.", fix: "Replace per-chunk counts, never accumulate" },
  { title: "A sandbox API disappeared", body: "The original execution sandbox (Piston) closed public access mid-build.", fix: "Whole coding track rebuilt on Judge0" },
  { title: "One rating, two tracks", body: "Design interviews and coding submissions are graded differently.", fix: "Both use one Elo formula and move one rating" },
];

export function BuildLog() {
  const ref = useRef(null);
  const progress = useSectionProgress(ref, ["start 70%", "end 55%"]);
  const [lit, setLit] = useState(-1);
  useMotionValueEvent(progress, "change", (p) => {
    const n = Math.min(BUILD_NOTES.length - 1, Math.floor(p * BUILD_NOTES.length + 0.15) - (p < 0.03 ? 1 : 0));
    setLit((x) => (x === n ? x : n));
  });
  return (
    <Band tone="room">
      <div className={cn(WIDE, "grid gap-x-20 gap-y-14 py-20 md:py-28 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]")}>
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SplitReveal by="lines" className={HEADLINE}>I built this to prepare myself.</SplitReveal>
          <p className="mt-7 max-w-[52ch] text-[18px] leading-relaxed text-[#e3dffb]">
            A solo full-stack project, not a funded company. It runs on free-tier hosting, so the first request after a quiet period can take a few extra seconds.
          </p>
          <p className="mt-7 text-[18px] font-semibold">Adhiswauran</p>
          <a href={`${GITHUB_URL}/commits`} target="_blank" rel="noopener noreferrer" className={cn("mt-1 inline-flex items-center gap-1.5 rounded text-[17px] underline decoration-white/40 underline-offset-4 hover:decoration-white", FOCUS)}>
            Commit history <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>
        <div ref={ref} className="relative">
          <h2 className="font-headline text-[30px] font-bold tracking-[-0.025em]">What broke, and the fix</h2>
          <div className="relative mt-8">
            <div aria-hidden="true" className="absolute bottom-0 left-[7px] top-2 w-[3px] rounded-full bg-white/15">
              <motion.div style={{ scaleY: progress }} className="h-full w-full origin-top rounded-full bg-[#ffe14d]" />
            </div>
            {BUILD_NOTES.map((n, i) => (
              <div key={n.title} className="relative pb-12 pl-12 last:pb-0">
                <span aria-hidden="true" className={cn("absolute left-0 top-1.5 h-[17px] w-[17px] rounded-full border-[3px] transition-colors duration-500", i <= lit ? "border-[#ffe14d] bg-[#ffe14d]" : "border-white/40 bg-[#1a1344]")} />
                <h3 className="font-headline text-[24px] font-bold leading-tight tracking-[-0.02em]">{n.title}</h3>
                <p className="mt-2 max-w-[54ch] text-[18px] leading-relaxed text-[#e3dffb]">{n.body}</p>
                <p className="mt-3 max-w-[54ch] text-[18px] font-semibold leading-relaxed">{n.fix}.</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Band>
  );
}

/* ============================================================ Prompts */

const PROMPTS = DEMO_KEYS.map((k) => ({ badge: COMPANY_SIM_DATA[k].badge, text: COMPANY_SIM_DATA[k].ask, persona: COMPANY_SIM_DATA[k].persona }));

function PromptCard({ p }) {
  return (
    <div className="index-card mr-5 min-h-[12.5rem] w-[300px] shrink-0 whitespace-normal px-5 pb-5 pt-3 md:w-[400px]">
      <div className="flex items-center justify-between gap-3">
        <span className="font-headline text-[18px] font-bold">{p.badge}</span>
        <span className="text-[14px] text-[#55537a]">{p.persona}</span>
      </div>
      <p className="mt-6 line-clamp-4 text-[17px] leading-normal">{p.text}</p>
    </div>
  );
}

export function Prompts() {
  const half = Math.ceil(PROMPTS.length / 2);
  return (
    <Band className="overflow-hidden">
      <div className={cn(WIDE, "grid items-end gap-x-16 gap-y-5 pb-12 pt-20 md:pt-28 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]")}>
        <SplitReveal by="lines" className={HEADLINE}>The kind of thing it asks.</SplitReveal>
        <p className="max-w-[46ch] text-[18px] leading-relaxed text-[#e3dffb]">Example prompts from the seven company profiles. Real sessions generate a fresh scenario every time. Scroll faster and they move faster.</p>
      </div>
      <div className="-rotate-[1.2deg] space-y-5 pb-28 pt-6">
        <VelocityMarquee baseVelocity={-1.6}>{PROMPTS.slice(0, half).concat(PROMPTS.slice(0, half)).map((p, i) => <PromptCard key={i} p={p} />)}</VelocityMarquee>
        <VelocityMarquee baseVelocity={1.6}>{PROMPTS.slice(half).concat(PROMPTS.slice(half)).map((p, i) => <PromptCard key={i} p={p} />)}</VelocityMarquee>
      </div>
    </Band>
  );
}

/* ========================================================== Final CTA */

export function FinalCta({ onGetStarted }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.86, 1]);
  const opacity = useTransform(scrollYProgress, [0, 0.6], [0.2, 1]);
  return (
    <Band className="overflow-hidden bg-[linear-gradient(120deg,#4a2fc4,#7434b8_55%,#a8327f)]">
      <div className="absolute inset-0">
        <DotField cell={12} className="opacity-40 mix-blend-screen" />
        <div className="absolute inset-0 bg-[radial-gradient(56rem_30rem_at_50%_50%,#5f31bd_40%,transparent_75%)]" />
      </div>
      <div ref={ref} className="relative px-5 py-28 text-center md:py-44">
        <motion.h2 style={{ scale, opacity }} className="mx-auto max-w-6xl font-headline text-[56px] font-extrabold leading-[0.92] tracking-[-0.045em] will-change-transform sm:text-[92px] lg:text-[136px]">
          Stop reading.<br />Start answering.
        </motion.h2>
        <p className="mx-auto mt-8 max-w-[40ch] text-balance text-[20px] leading-relaxed text-white">One question, scored and marked by AI, with what to study next.</p>
        <div className="mt-10 flex justify-center">
          <Magnetic>
            <button onClick={onGetStarted} className={cn("btn-liquid flex items-center gap-2 rounded-full px-10 py-5 text-[18px] font-semibold", FOCUS)}>
              Try a free question <ArrowRight size={18} />
            </button>
          </Magnetic>
        </div>
        <p className="mx-auto mt-6 w-fit text-[16px] text-white">No card. No account needed to start.</p>
      </div>
    </Band>
  );
}

/* ============================================================= Footer */

export function Footer({ nav, onNavigatePrivacy, onNavigateTerms }) {
  return (
    <footer className="bg-[#0d0926]">
      <div className={cn(WIDE, "grid grid-cols-1 gap-8 py-16 md:grid-cols-4")}>
        <div className="md:col-span-2">
          <p className="flex items-center gap-3 font-headline text-[22px] font-bold">
            <LogoMark size={28} />
            InterviewCoach
          </p>
          <p className="mt-3 max-w-sm text-[16px] leading-relaxed text-[#cdc9ec]">AI interview practice. Company styles are our own profiles: not affiliated with, or endorsed by, any company named here.</p>
        </div>
        <div className="space-y-2 text-[16px]">
          <p className="text-[#cdc9ec]">Product</p>
          {nav.length === 0 && <a href="/" className="block text-white/85 hover:text-white">Home</a>}
          {nav.map((n) => (
            <a key={n.id} href={`#${n.id}`} onClick={(e) => { e.preventDefault(); scrollToTarget(document.getElementById(n.id)); }} className="block text-white/85 hover:text-white">{n.label}</a>
          ))}
        </div>
        <div className="space-y-2 text-[16px]">
          <p className="text-[#cdc9ec]">More</p>
          <a href="/about" className="block text-white/85 hover:text-white">How it's built</a>
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="block text-white/85 hover:text-white">GitHub</a>
          <button onClick={() => onNavigatePrivacy?.()} className="block text-white/85 hover:text-white">Privacy</button>
          <button onClick={() => onNavigateTerms?.()} className="block text-white/85 hover:text-white">Terms</button>
        </div>
      </div>
      <div className={cn(WIDE, "flex flex-col justify-between gap-2 pb-8 text-[15px] text-[#cdc9ec] md:flex-row")}>
        <p>© 2026 InterviewCoach</p>
        <p>Made by Adhiswauran</p>
      </div>
    </footer>
  );
}
