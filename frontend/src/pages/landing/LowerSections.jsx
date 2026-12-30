// frontend/src/pages/landing/LowerSections.jsx
//
// The second half of the landing page. Every section here is driven by
// scroll position rather than one-shot entrances, so it moves in both
// directions and never sits still:
//   How        — a rail draws across the three steps; each step runs a
//                small live preview of that stage of the product
//   Graph      — topics get "diagnosed" one by one as you scroll; press one
//                and the real graph lists what to study before it
//   Stack      — the real architecture as a diagram; the visitor sends a
//                request through and sees the path it takes
//   BuildLog   — an incident log with a progress rail
//   Prompts    — sample questions drifting with scroll velocity
//   FinalCta / Footer — a closing headline and a wordmark that fills in

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import DotField from "../../components/fx/DotField";
import SplitReveal from "../../components/fx/SplitReveal";
import { Logo } from "../../components/app/LogoMark";
import Reveal from "../../components/fx/Reveal";
import Magnetic from "../../components/fx/Magnetic";
import { VelocityMarquee } from "../../components/fx/Effects";
import { scrollToTarget } from "../../components/fx/SmoothScroll";
import { cn } from "../../lib/utils";
import { Band, HEADLINE, WIDE } from "./blueprint";
import { ARCHITECTURE_CARDS, COMPANY_SIM_DATA, DEMO_KEYS, KNOWLEDGE_CATEGORIES, TOTAL_KG_NODES } from "./content";
import { studyPath } from "./topicGraph";

export const GITHUB_URL = "https://github.com/adhi2801/Interview-Coach-AI";
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black";
const H2 = "mt-6 text-4xl font-semibold leading-[1.02] tracking-[-0.04em] md:text-6xl";

function useSectionProgress(ref, offset) {
  const { scrollYProgress } = useScroll({ target: ref, offset });
  return useSpring(scrollYProgress, { stiffness: 160, damping: 32, mass: 0.35, restDelta: 0.0005 });
}

/* ================================================================ How */

const ALL_NODES = KNOWLEDGE_CATEGORIES.flatMap((c) => c.nodes);
const ORDER = new Map(ALL_NODES.map((n, i) => [n.name, i]));

function chipClass(status, done) {
  if (!done) return "border-white/15 text-[#a49fd0]";
  if (status === "passed") return "border-emerald-300/50 bg-emerald-400/15 text-emerald-100";
  if (status === "gap") return "border-[#ffe14d] bg-[#ffe14d] font-semibold text-[#1b1938]";
  return "border-white/25 bg-white/5 text-[#cdc9ec]";
}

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
  const [topic, setTopic] = useState("Distributed Systems");
  const path = useMemo(() => studyPath(topic), [topic]);
  // 93 buttons at once is a wall, so only the subjects on a path opened so
  // far are shown until the visitor asks for the rest.
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState(() => new Set(studyPath("Distributed Systems")));
  const pick = (name) => { setTopic(name); setOpen((o) => new Set([...o, ...studyPath(name)])); };
  const shown = KNOWLEDGE_CATEGORIES.filter((c) => all || c.nodes.some((n) => open.has(n.name)));
  // One tab stop for the whole map; the arrow keys walk it.
  const walk = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const chips = [...chipsRef.current.querySelectorAll("button[data-topic]")];
    if (!chips.includes(e.target)) return;
    const next = chips[(chips.indexOf(e.target) + step + chips.length) % chips.length];
    next.focus();
    pick(next.dataset.topic);
  };

  return (
    <Band id="graph">
      <div className="mx-auto grid max-w-[1480px] grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <div className="px-5 pb-10 pt-20 sm:px-8 lg:sticky lg:top-16 lg:py-14 xl:pl-12">
            <SplitReveal by="lines" className="text-balance font-headline text-[42px] font-extrabold leading-[0.96] tracking-[-0.04em] sm:text-[60px] lg:text-[clamp(44px,min(4vw,7.8vh),64px)]">
              {TOTAL_KG_NODES} topics. Every prerequisite.
            </SplitReveal>
            <p className="mt-5 max-w-[44ch] text-[18px] leading-relaxed text-[#e3dffb]">
              Each answer is tagged against the graph. Gaps trace back to what you need first, so you know where to start. Press any topic to see what it rests on.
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

            <div className="mt-10" aria-live="polite">
              <p className="text-[17px] text-[#e3dffb]">{path.length > 1 ? "To fill this gap, study in this order:" : "Nothing comes before this one. Start here:"}</p>
              <ol key={topic} className="mt-4 grid gap-1.5">
                {path.map((t, i) => (
                  <li key={t} style={{ animationDelay: `${i * 60}ms` }} className="path-step flex items-center gap-3 font-headline text-[20px] font-bold text-white">
                    <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-md text-[16px] tabular-nums text-[#1b1938]", t === topic ? "bg-[#ffe14d]" : "bg-[#f4f5fb]")}>{i + 1}</span>
                    {t}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
        <div ref={chipsRef} onKeyDown={walk} className="grid grid-cols-1 content-start gap-x-8 gap-y-8 px-5 pb-20 sm:grid-cols-2 sm:px-8 lg:col-span-7 lg:py-16 xl:pr-12">
          {/* Phones: the tallies ride along with the chips. */}
          <div className="sticky top-16 z-10 flex items-center justify-between gap-3 -mx-5 border-y border-white/15 bg-[#1a1344] px-5 py-3 sm:-mx-8 sm:px-8 text-[15px] sm:col-span-2 lg:hidden">
            <span className="flex items-center gap-1.5 text-emerald-300"><span className="h-1.5 w-1.5 bg-emerald-400" />{tally.passed} solid</span>
            <span className="flex items-center gap-1.5 text-[#ffe14d]"><span className="h-1.5 w-1.5 bg-[#ffe14d]" />{tally.gap} gaps</span>
            <span className="tabular-nums text-[#cdc9ec]">{done}/{TOTAL_KG_NODES}</span>
          </div>
          {shown.map((cat) => (
            <div key={cat.title}>
              <p className="mb-3 font-headline text-[19px] font-bold text-white">
                {cat.title} <span className="font-medium text-[#cdc9ec]">{cat.nodes.length}</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {cat.nodes.map((n) => {
                  const d = ORDER.get(n.name) < done;
                  return (
                    <button key={n.name} type="button" data-topic={n.name} tabIndex={n.name === topic ? 0 : -1} aria-pressed={n.name === topic} onClick={() => pick(n.name)}
                      className={cn("rounded-md border px-2.5 py-1.5 text-[15px] transition-[color,background-color,border-color,box-shadow] duration-300 hover:border-white", chipClass(n.status, d),
                        n.name === topic ? "ring-2 ring-white ring-offset-2 ring-offset-[#1a1344]" : path.includes(n.name) && "!border-white !bg-[#f4f5fb] !font-semibold !text-[#1b1938]")}>
                      {n.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          {!all && (
            <button type="button" onClick={() => setAll(true)} className={cn("min-h-12 justify-self-start rounded-full border border-white/35 px-6 text-[16px] font-semibold text-white transition-colors hover:border-white hover:bg-white/10 sm:col-span-2", FOCUS)}>
              Show all {TOTAL_KG_NODES} topics
            </button>
          )}
        </div>
      </div>
    </Band>
  );
}

/* ============================================================== Stack */

// The real request paths. Coordinates for a wide and a tall layout.
const NODES = {
  web: { label: "Browser", sub: "React 19 · Vite", wide: [30, 170], tall: [110, 20] },
  api: { label: "FastAPI", sub: "sessions · scoring", wide: [390, 170], tall: [110, 250] },
  claude: { label: "AI models", sub: "questions · grading", wide: [780, 30], tall: [5, 500] },
  pg: { label: "PostgreSQL", sub: "answers · graph · history", wide: [780, 170], tall: [125, 500] },
  judge: { label: "Sandbox", sub: "runs your code", wide: [780, 310], tall: [245, 500] },
};
const NW = { wide: [190, 80], tall: [140, 76] };
const NW_SMALL = [110, 76];
const EDGES = [
  { from: "web", to: "api", label: "HTTPS · JSON", lane: -16 },
  { from: "web", to: "api", label: "WebSocket · voice", lane: 16 },
  { from: "api", to: "claude" },
  { from: "api", to: "pg" },
  { from: "api", to: "judge" },
];
// What the visitor can send through the diagram: the edges it crosses, in
// order, and back where the reply returns.
const TRIPS = [
  { name: "Submit an answer", legs: [[0], [2], [2, "back"], [3], [0, "back"]], says: "FastAPI sends the answer to the AI grader to be scored, saves the result in PostgreSQL, and the browser picks it up." },
  { name: "Run code", legs: [[0], [4], [4, "back"], [0, "back"]], says: "A sandbox runs the code against the tests, and the results come back." },
  { name: "Speak", legs: [[1], [1, "back"]], says: "The recording goes over the WebSocket. The server turns it into text and sends the text back; the audio isn't kept." },
];
const LEG_MS = 850;

// Moves the dot of one diagram along a trip; returns a stop function.
function travel(svg, legs) {
  const dot = svg.querySelector("[data-dot]");
  const wires = legs.map(([edge]) => svg.querySelector(`[data-edge="${edge}"]`));
  let frame = 0;
  const start = performance.now();
  const step = (now) => {
    const t = Math.max(0, now - start) / LEG_MS;
    const leg = Math.floor(t);
    if (leg >= legs.length) { dot.setAttribute("opacity", "0"); return; }
    const along = legs[leg][1] ? 1 - (t - leg) : t - leg;
    const { x, y } = wires[leg].getPointAtLength(along * wires[leg].getTotalLength());
    dot.setAttribute("cx", x); dot.setAttribute("cy", y); dot.setAttribute("opacity", "1");
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(frame); dot.setAttribute("opacity", "0"); };
}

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
    <svg data-diagram={mode} viewBox={vb} className={className} role="img" aria-label="Architecture: the browser talks to a FastAPI backend over HTTPS and a voice WebSocket; the backend calls the AI models, PostgreSQL and the code sandbox.">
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
            <path data-edge={i} d={d} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="2" />
            <Wire d={d} id={id} i={i} progress={progress} stroke={`url(#wire-${mode})`} />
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
            {hub && <rect x={b.x - 5} y={b.y - 5} width={b.w + 10} height={b.h + 10} rx="16" fill="none" stroke="rgba(167,139,255,0.45)" />}
            <text x={b.cx} y={b.cy - 4} textAnchor="middle" className="fill-white text-[17px] font-bold">{n.label}</text>
            <text x={b.cx} y={b.cy + 17} textAnchor="middle" className="fill-[#e3dffb] text-[13px]">
              {mode === "tall" && b.w < 130 ? n.sub.split(" · ")[0] : n.sub}
            </text>
          </g>
        );
      })}
      <circle data-dot r="6.5" fill="#ffe14d" opacity="0" />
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
  const [trip, setTrip] = useState(null);
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);
  function send(next) {
    stop.current?.();
    setTrip(next);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return; // the sentence says it all
    const shown = [...ref.current.querySelectorAll("svg[data-diagram]")].find((svg) => svg.getBoundingClientRect().width > 0);
    if (shown) stop.current = travel(shown, next.legs);
  }
  return (
    <>
      <Band id="stack" tone="film">
        <div ref={ref} className={cn(WIDE, "py-10 md:py-12")}>
          <div className="text-center">
            <p className="text-[16px] text-[#cdc9ec]">These are the real request paths. Send something through to see which one it takes.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              {TRIPS.map((t) => (
                <button key={t.name} type="button" onClick={() => send(t)} aria-pressed={trip === t}
                  className={cn("min-h-11 rounded-full px-5 text-[16px] font-semibold transition-colors", trip === t ? "bg-[#f4f5fb] text-[#1b1938]" : "bg-white/10 text-white hover:bg-white/20")}>
                  {t.name}
                </button>
              ))}
            </div>
            <p role="status" className="mx-auto mt-4 min-h-[3.4em] max-w-[62ch] text-balance text-[17px] leading-relaxed text-white">{trip?.says}</p>
          </div>
          <Diagram mode="wide" progress={progress} className="mt-4 hidden max-h-[calc(100svh-18.5rem)] min-h-[20rem] w-full md:block" />
          <Diagram mode="tall" progress={progress} className="mx-auto mt-4 block w-full max-w-[420px] md:hidden" />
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
  { title: "The same questions kept coming back", body: "Questions were picked from a bank of 60 by best match, so the same role and level always started from the same one.", fix: "The app picks the skill and situation you have met least, and refuses repeats" },
  { title: "A silent WPM inflation bug", body: "The coach compounded word counts on every debounced chunk instead of replacing them, so reported pace climbed past 560 WPM the longer you typed.", fix: "Replace per-chunk counts, never accumulate" },
  { title: "A sandbox API disappeared", body: "The original execution sandbox (Piston) closed public access mid-build.", fix: "Moved to another service, then Python to a sandbox of our own" },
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
        <motion.h2 style={{ scale, opacity }} className="mx-auto max-w-6xl font-headline text-[56px] font-extrabold leading-[0.92] tracking-[-0.045em] will-change-transform sm:text-[92px] lg:text-[clamp(72px,min(7.6vw,15vh),136px)]">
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
          <p><Logo size={44} className="gap-3 text-[28px]" /></p>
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
