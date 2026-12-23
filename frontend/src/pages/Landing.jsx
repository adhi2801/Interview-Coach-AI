// frontend/src/pages/Landing.jsx
//
// Landing page, v3. One system, three layers:
//   A — blueprint structure: a single framed column with visible rails,
//       marked section boundaries, hatched pauses, mono section labels,
//       one indigo accent.
//   C — the product tells the story: a live replica of the interview room
//       plays one full question as you scroll, and each feature has its own
//       self-playing demo of the real UI.
//   B — a few cinematic moments: the GPU dot-matrix field, iridescent
//       display type, scroll-filled manifesto, a big-type band moving with
//       scroll.
//
// Performance budget (measured with a CDP scroll benchmark): only transform
// and opacity animate; one live-blur surface (the nav); the WebGL field
// renders only while on screen; nothing re-renders the page per frame.
// The hero and nav use CSS-only motion and paint from a small chunk; the
// rest of the page (Motion, GSAP, Lenis) loads in landing/BelowFold.
//
// Content is real: the problem count is read from the live API at load
// (see landing/liveCounts), topic counts come from the graph data, and demo
// values are labelled as examples.

import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, GitBranch, Play } from "lucide-react";
import DotField from "../components/fx/DotField";
import { cn } from "../lib/utils";
import { FRAME, Iridescent, Label, Section } from "./landing/blueprint";
import { useProblemCount } from "./landing/liveCounts";
import MarkedAnswer from "./landing/MarkedAnswer";
import LogoMark from "../components/app/LogoMark";

// Same as LowerSections' GITHUB_URL; repeated so the hero's chunk stays small.
const GITHUB_URL = "https://github.com/adhi2801/Interview-Coach-AI";

const BelowFold = lazy(() => import("./landing/BelowFold"));

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black";

const NAV = [
  { id: "film", label: "Film" },
  { id: "demo", label: "Demo" },
  { id: "features", label: "Features" },
  { id: "proof", label: "Proof" },
  { id: "graph", label: "Knowledge graph" },
];

const STATS = [
  ["93", "CS topics in the graph"],
  ["problems", "verified coding problems"],
  ["5", "scoring dimensions"],
  ["4", "editor languages"],
];

export default function Landing({ onGetStarted, onSignIn, onNavigatePrivacy, onNavigateTerms }) {
  const [below, setBelow] = useState(false);
  const pending = useRef(null);

  // Mount the rest of the page once the hero has painted and the browser is
  // idle, or as soon as the visitor scrolls, whichever comes first.
  useEffect(() => {
    if (below) return undefined;
    const show = () => setBelow(true);
    const idle = window.requestIdleCallback ? window.requestIdleCallback(show, { timeout: 2500 }) : window.setTimeout(show, 1200);
    const events = ["scroll", "wheel", "touchstart", "keydown"];
    events.forEach((e) => window.addEventListener(e, show, { once: true, passive: true }));
    return () => {
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      events.forEach((e) => window.removeEventListener(e, show));
    };
  }, [below]);

  // A nav link clicked before the sections exist: mount them, then scroll.
  const goTo = useCallback(
    (id) => {
      const el = document.getElementById(id);
      if (el || below) {
        scrollToSection(el);
        return;
      }
      pending.current = id;
      setBelow(true);
    },
    [below]
  );
  const onMounted = useCallback(() => {
    const id = pending.current;
    pending.current = null;
    if (id) requestAnimationFrame(() => scrollToSection(document.getElementById(id)));
  }, []);

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#050507] font-sans text-white selection:bg-indigo-500/40">
      <TopNav onGetStarted={onGetStarted} onSignIn={onSignIn} goTo={goTo} />
      <main>
        <Hero onGetStarted={onGetStarted} />
        {below && (
          <Suspense fallback={<div className="min-h-screen" aria-hidden="true" />}>
            <BelowFold
              nav={NAV}
              onGetStarted={onGetStarted}
              onNavigatePrivacy={onNavigatePrivacy}
              onNavigateTerms={onNavigateTerms}
              onMounted={onMounted}
            />
          </Suspense>
        )}
      </main>
    </div>
  );
}

// Smooth scroll through Lenis once it is running (BelowFold starts it).
function scrollToSection(el) {
  if (!el) return;
  import("../components/fx/SmoothScroll").then(({ scrollToTarget }) => scrollToTarget(el));
}

// A light magnetic pull for the primary button: CSS transform only, so the
// hero needs no animation library. Fine pointers only, never with reduced motion.
function Magnetic({ children, strength = 0.25 }) {
  const ref = useRef(null);
  const ok = useRef(false);
  useEffect(() => {
    ok.current = window.matchMedia("(pointer: fine)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);
  const move = (e) => {
    if (!ok.current || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const x = (e.clientX - (r.left + r.width / 2)) * strength;
    const y = (e.clientY - (r.top + r.height / 2)) * strength;
    ref.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };
  const leave = () => {
    if (ref.current) ref.current.style.transform = "";
  };
  return (
    <span ref={ref} onPointerMove={move} onPointerLeave={leave} className="magnetic inline-block">
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ nav */

function TopNav({ onGetStarted, onSignIn, goTo }) {
  const go = (e, id) => {
    e.preventDefault();
    if (id === "top") window.scrollTo({ top: 0, behavior: "smooth" });
    else goTo(id);
  };
  return (
    // Only transform animates here: animating opacity would make the header a
    // "backdrop root", and the glass would have nothing behind it to blur.
    <header
      className="nav-glass nav-drop fixed inset-x-0 top-0 z-50 border-b border-white/[0.08]"
    >
      <div>
        <nav aria-label="Primary" className={cn(FRAME, "flex h-16 items-center justify-between border-x border-white/[0.08] px-5")}>
          <a href="#top" onClick={(e) => go(e, "top")} className={cn("flex items-center gap-3 rounded", FOCUS)}>
            <LogoMark size={28} />
            <span className="text-[15px] font-semibold tracking-tight">InterviewCoach</span>
          </a>
          <ul className="hidden items-center gap-7 lg:flex">
            {NAV.map((n) => (
              <li key={n.id}>
                <a href={`#${n.id}`} onClick={(e) => go(e, n.id)} className={cn("text-[13px] text-white/55 transition-colors hover:text-white", FOCUS)}>
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-4">
            <button onClick={onSignIn} className={cn("hidden text-[13px] text-white/60 transition-colors hover:text-white sm:block", FOCUS)}>Sign in</button>
            <button onClick={onGetStarted} className={cn("group flex items-center gap-2 bg-white px-4 py-2 text-[13px] font-semibold text-black transition-colors hover:bg-indigo-100", FOCUS)}>
              Start free <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
}

/* ----------------------------------------------------------------- hero */

function MaskLine({ children, delay, className }) {
  return (
    <span className="block overflow-hidden pb-[0.08em]">
      <span className={cn("mask-up block", className)} style={{ animationDelay: `${delay}s` }}>
        {children}
      </span>
    </span>
  );
}

function Hero({ onGetStarted }) {
  const problems = useProblemCount();
  return (
    <Section id="top" rule={false} className="pt-16" innerClassName="overflow-clip">
      {/* The field covers the first screen only, not the whole hero: the
          interview window below is opaque, and a canvas the height of the
          hero redrew more than twice the pixels every frame for dots nobody
          could see. It fades out where the window rises from it. */}
      <div className="absolute inset-x-0 top-0 h-[100svh] max-h-[1000px]">
        <DotField className="opacity-90" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,rgba(5,5,7,0.2),#050507_75%)]" />
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-b from-transparent to-[#050507]" />
      </div>

      <div className="relative px-6 pb-14 pt-20 md:px-12 md:pt-28">
        <div className="fade-in" style={{ animationDelay: "0.1s" }}>
          <Label>Mock interviews, marked like a real panel · free</Label>
        </div>

        <h1 className="mt-7 max-w-5xl text-[44px] font-semibold leading-[0.98] tracking-[-0.045em] sm:text-7xl lg:text-[104px]">
          <MaskLine delay={0.15}>A real interview.</MaskLine>
          <MaskLine delay={0.28} className="font-display font-normal italic tracking-[-0.02em]"><Iridescent>Not a practice quiz.</Iridescent></MaskLine>
        </h1>

        <div
          style={{ animationDelay: "0.55s" }}
          className="fade-up mt-8 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between"
        >
          <p className="max-w-xl text-[17px] leading-relaxed text-white/60 md:text-lg">
            An AI interviewer that asks what the company would ask, pushes back when your answer is thin, runs your code against hidden tests,
            and tells you what to study next.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Magnetic>
              <button onClick={onGetStarted} className={cn("btn-liquid flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-semibold", FOCUS)}>
                <Play size={14} className="fill-current" /> Try your first question
              </button>
            </Magnetic>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={cn("flex items-center gap-2 rounded-full border border-white/15 px-6 py-3.5 text-sm font-semibold text-white/85 transition-colors hover:border-white/35 hover:text-white", FOCUS)}
            >
              <GitBranch size={15} /> Source
            </a>
          </div>
        </div>
      </div>

      {/* The product's signature: an answer, marked by the grader's pen. */}
      <div className="fade-in relative px-4 pb-16 pt-4 md:px-12 md:pb-24" style={{ animationDelay: "0.75s" }}>
        <MarkedAnswer />
      </div>

      {/* Stats: real counts, bordered like a spec sheet. */}
      <div className="relative grid grid-cols-2 border-t border-white/[0.08] bg-[#050507]/70 md:grid-cols-4">
        {STATS.map(([n, label], i) => (
          <div
            key={label}
            style={{ animationDelay: `${0.8 + i * 0.08}s` }}
            className={cn("fade-in px-6 py-6 md:px-8", i % 2 === 0 && "border-r border-white/[0.08]", i < 2 && "border-b border-white/[0.08] md:border-b-0", i === 1 && "md:border-r")}
          >
            <p className="text-4xl font-semibold tracking-[-0.04em] tabular-nums md:text-5xl">{n === "problems" ? problems : n}</p>
            <p className="mt-1 text-[13px] text-white/55">{label}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}
