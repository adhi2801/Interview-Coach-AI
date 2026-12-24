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
import { Iridescent } from "./landing/blueprint";
import { useProblemCount } from "./landing/liveCounts";
import MarkedAnswer from "./landing/MarkedAnswer";
import { Logo } from "../components/app/LogoMark";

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

export default function Landing({ onAuth, onGetStarted, onSignIn, onNavigatePrivacy, onNavigateTerms }) {
  const [below, setBelow] = useState(false);
  const pending = useRef(null);
  const complete = useRef(false);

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

  // A nav link clicked before every section is in place: mount them, then
  // scroll, so nothing grows above the target on the way there.
  const goTo = useCallback(
    (id) => {
      if (complete.current) {
        scrollToSection(document.getElementById(id));
        return;
      }
      pending.current = id;
      setBelow(true);
    },
    []
  );
  const onMounted = useCallback(() => {
    complete.current = true;
    const id = pending.current;
    pending.current = null;
    if (id) requestAnimationFrame(() => scrollToSection(document.getElementById(id)));
  }, []);

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#0d0926] font-sans text-white selection:bg-indigo-500/40">
      <TopNav onGetStarted={onGetStarted} onSignIn={onSignIn} goTo={goTo} />
      <main>
        {/* On a phone, straight to the question: the heading would push the box off screen. */}
        <Hero onTry={() => goTo(window.innerWidth < 1024 ? "try" : "demo")} />
        {below && (
          <Suspense fallback={<div className="min-h-screen" aria-hidden="true" />}>
            <BelowFold
              nav={NAV}
              onAuth={onAuth}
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
      className="nav-drop fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#17103d]"
    >
      <div>
        <nav aria-label="Primary" className="mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between px-5 sm:px-8 xl:px-12">
          <a href="#top" onClick={(e) => go(e, "top")} className={cn("flex min-h-11 items-center gap-3 rounded", FOCUS)}>
            <Logo motion="draw" />
          </a>
          <ul className="hidden items-center gap-7 lg:flex">
            {NAV.map((n) => (
              <li key={n.id}>
                <a href={`#${n.id}`} onClick={(e) => go(e, n.id)} className={cn("flex min-h-11 items-center text-[15px] text-[#cdc9ec] transition-colors hover:text-white", FOCUS)}>
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-4">
            <button onClick={onSignIn} className={cn("hidden min-h-11 text-[15px] text-[#e3dffb] transition-colors hover:text-white sm:block", FOCUS)}>Sign in</button>
            <button onClick={onGetStarted} className={cn("group flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-black transition-colors hover:bg-indigo-100", FOCUS)}>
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

function Hero({ onTry }) {
  const problems = useProblemCount();
  return (
    <section id="top" className="relative overflow-clip pt-16">
      {/* The field covers the first screen only, not the whole hero: the
          interview window below is opaque, and a canvas the height of the
          hero redrew more than twice the pixels every frame for dots nobody
          could see. It fades out where the window rises from it. */}
      <div aria-hidden="true" className="desk absolute inset-0" />
      <div className="absolute inset-x-0 top-0 h-[100svh] max-h-[1000px]">
        <DotField className="opacity-50 mix-blend-screen" />
        {/* Keeps the dots off the words. */}
        <div className="absolute inset-0 bg-[radial-gradient(48rem_38rem_at_24%_62%,#1f1750_35%,transparent_75%)]" />
        <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-b from-transparent to-[#1a1344]" />
      </div>

      {/* The promise and the proof share the first screen: the headline beside
          the thing you actually get. */}
      <div className="relative mx-auto grid max-w-[1400px] items-start gap-x-14 gap-y-14 px-5 pb-20 pt-14 sm:px-8 md:pt-20 lg:pt-[clamp(32px,6.5vh,72px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] lg:pb-24 xl:px-12">
        <div className="lg:sticky lg:top-28">
          <h1 className="font-headline text-[56px] font-extrabold leading-[0.92] tracking-[-0.045em] sm:text-[84px] lg:text-[clamp(56px,min(5.5vw,10.6vh),96px)]">
            <MaskLine delay={0.1}>A real interview.</MaskLine>
            <MaskLine delay={0.22}><Iridescent className="text-balance">Not a practice quiz.</Iridescent></MaskLine>
          </h1>
          <div style={{ animationDelay: "0.4s" }} className="fade-up mt-6">
            <p className="max-w-[34ch] text-pretty text-[19px] leading-relaxed text-[#e3dffb]">
              Pick a company and a role. It asks, pushes back on your answers, marks what you said and tells you what to study next. Free.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Magnetic>
                <button onClick={onTry} className={cn("btn-liquid flex items-center gap-2 rounded-full px-8 py-4 text-[16px] font-semibold", FOCUS)}>
                  <Play size={15} className="fill-current" /> Try your first question
                </button>
              </Magnetic>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={cn("flex items-center gap-2 rounded-full border border-white/30 px-6 py-4 text-[16px] font-semibold text-white transition-colors hover:border-white/60 hover:bg-white/10", FOCUS)}
              >
                <GitBranch size={16} /> Source
              </a>
            </div>
          </div>
        </div>

        <div className="fade-in" style={{ animationDelay: "0.35s" }}>
          <MarkedAnswer />
        </div>
      </div>

      {/* Stats: real counts, bordered like a spec sheet. */}
      <div className="relative border-t border-white/15 bg-[#120d31]/70">
      <div className="mx-auto grid max-w-[1400px] grid-cols-2 md:grid-cols-4">
        {STATS.map(([n, label], i) => (
          <div
            key={label}
            style={{ animationDelay: `${0.8 + i * 0.08}s` }}
            className={cn("fade-in px-6 py-6 md:px-8", i % 2 === 0 && "border-r border-white/[0.08]", i < 2 && "border-b border-white/[0.08] md:border-b-0", i === 1 && "md:border-r")}
          >
            <p className="font-headline text-5xl font-extrabold tracking-[-0.04em] tabular-nums md:text-6xl">{n === "problems" ? problems : n}</p>
            <p className="mt-1 text-[16px] text-[#cdc9ec]">{label}</p>
          </div>
        ))}
      </div>
      </div>
    </section>
  );
}
