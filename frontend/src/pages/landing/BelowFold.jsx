// frontend/src/pages/landing/BelowFold.jsx
//
// Everything on the landing page below the hero. It is its own chunk: the
// hero paints from a small bundle with CSS-only motion, and this (Motion,
// GSAP, Lenis and the scroll-scrubbed demos) mounts when the browser is first
// idle, on the first scroll, or at once when a nav link asks for a section.

import React, { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import SplitReveal from "../../components/fx/SplitReveal";
import ScrollFillText from "../../components/fx/ScrollFillText";
import SmoothScroll from "../../components/fx/SmoothScroll";
import MotionScope from "../../components/MotionScope";
import { prefersReducedMotion } from "../../lib/motion";
import { ScrollTrigger, useGSAP } from "../../lib/gsap";
import { cn } from "../../lib/utils";
import { Band, HEADLINE, WIDE } from "./blueprint";
import InterviewDemo, { DEMO_STEPS, stepFor } from "./InterviewDemo";
import FeatureTabs from "./FeatureTabs";
import ScrollFilm from "./ScrollFilm";
import { useProblemCount } from "./liveCounts";
import { FinalCta, Footer, Graph, Prompts } from "./LowerSections";

const PARTS = 6;

export default function BelowFold({ nav, onGetStarted, onNavigatePrivacy, onNavigateTerms, onMounted }) {
  // Mounted in parts, one per idle moment: laying out the whole page at
  // once would freeze a phone for a second.
  const [part, setPart] = useState(1);
  useEffect(() => {
    if (part === PARTS) { onMounted?.(); return undefined; }
    const next = () => setPart((n) => n + 1);
    if (!("requestIdleCallback" in window)) { const t = setTimeout(next, 60); return () => clearTimeout(t); }
    const id = window.requestIdleCallback(next, { timeout: 300 });
    return () => window.cancelIdleCallback(id);
  }, [part, onMounted]);
  return (
    <MotionScope>
      {/* Smooth scrolling drives the scroll-scrubbed sequences; the app
          itself scrolls natively. */}
      <SmoothScroll />
      <ScrollFilm />
      <Manifesto />
      {part >= 2 && <DemoSection />}
      {part >= 3 && <Features />}
      {part >= 4 && <Proof />}
      {part >= 5 && <Graph />}
      {part >= PARTS && (
        <>
          <Prompts />
          <FinalCta onGetStarted={onGetStarted} />
          <Footer nav={nav} onNavigatePrivacy={onNavigatePrivacy} onNavigateTerms={onNavigateTerms} />
        </>
      )}
    </MotionScope>
  );
}

/* ------------------------------------------------------------ manifesto */

const MANIFESTO_ACCENTS = ["push", "back", "out", "loud"];

function Manifesto() {
  return (
    <Band tone="paper">
      <div className={cn(WIDE, "py-24 md:py-40")}>
        <ScrollFillText
          className="max-w-[20ch] font-headline text-[36px] font-bold leading-[1.08] tracking-[-0.035em] sm:max-w-[28ch] sm:text-[52px] lg:text-[72px]"
          text="Most interview prep is a list of questions and an answer key. Real interviews push back, change direction halfway, and judge how you think out loud. This one does too, then shows you exactly where you fell short."
          accentWords={MANIFESTO_ACCENTS}
          accentClassName="text-[#5a3fd6]"
        />
      </div>
    </Band>
  );
}

/* ------------------------------------------------ pinned product demo */

function useMediaQuery(q) {
  const [match, setMatch] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setMatch(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [q]);
  return match;
}

// Phase boundaries per step, so each step's rail fills exactly in time with
// what the demo is showing.
const STEP_RANGES = DEMO_STEPS.map((d) => d.range);

function StepRail({ progress, i, on }) {
  const scaleY = useTransform(progress, STEP_RANGES[i], [0, 1], { clamp: true });
  return (
    <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] rounded-full bg-white/15">
      <motion.span style={{ scaleY }} className={cn("absolute inset-0 origin-top", on ? "bg-[#ffe14d]" : "bg-[#ffe14d]/40")} />
    </span>
  );
}

function StepBarSegment({ progress, i }) {
  const scaleX = useTransform(progress, STEP_RANGES[i], [0, 1], { clamp: true });
  return (
    <span className="relative h-[3px] flex-1 overflow-hidden bg-white/10">
      <motion.span style={{ scaleX }} className="absolute inset-0 origin-left bg-[#ffe14d]" />
    </span>
  );
}

function DemoSection() {
  const pinRef = useRef(null);
  const demoRef = useRef(null);
  const raw = useMotionValue(0);
  const progress = useSpring(raw, { stiffness: 140, damping: 28, mass: 0.4 });
  const [step, setStep] = useState(0);
  useMotionValueEvent(progress, "change", (v) => {
    const next = stepFor(v);
    setStep((s) => (s === next ? s : next));
  });

  const desktop = useMediaQuery("(min-width: 1024px)");
  const reduced = prefersReducedMotion();

  // Desktop: the section pins and scroll position scrubs the demo.
  useGSAP(
    () => {
      if (!desktop || reduced || !pinRef.current) return undefined;
      const st = ScrollTrigger.create({
        trigger: pinRef.current,
        start: "top top+=64",
        end: "+=2400",
        pin: true,
        anticipatePin: 1,
        onUpdate: (self) => raw.set(self.progress),
      });
      return () => st.kill();
    },
    { dependencies: [desktop, reduced] }
  );

  // Phones / tablets: no pinning; scrolling through the demo window scrubs
  // it, so what you see always matches the step bar (and rewinds on the way
  // back up). Reduced motion shows the finished state.
  const { scrollYProgress: mobileP } = useScroll({ target: demoRef, offset: ["start 70%", "end 85%"] });
  useMotionValueEvent(mobileP, "change", (v) => {
    if (!desktop && !reduced) raw.set(v);
  });
  useEffect(() => {
    if (reduced) raw.set(1);
    else if (!desktop) raw.set(mobileP.get());
  }, [desktop, reduced, raw, mobileP]);

  return (
    <Band id="demo">
      <div ref={pinRef} className="mx-auto grid max-w-[1480px] grid-cols-1 lg:min-h-[calc(100vh-64px)] lg:grid-cols-12">
        <div className="flex flex-col px-5 pb-6 pt-16 sm:px-8 lg:col-span-4 lg:justify-center lg:py-8 xl:pl-12">
          <div>
            <SplitReveal by="lines" pinned className="font-headline text-[44px] font-extrabold leading-[0.96] tracking-[-0.04em] sm:text-[60px] lg:text-[56px] xl:text-[64px]">
              Watch one question play out.
            </SplitReveal>
          </div>
          {/* Desktop: the full step list, each rail filling in sync with the demo. */}
          <ol className="mt-8 hidden lg:block">
            {DEMO_STEPS.map((s, i) => {
              const on = i === step;
              return (
                <li key={s.title} className="relative py-2.5 pl-5">
                  <StepRail progress={progress} i={i} on={on} />
                  <p className={cn("text-[19px] font-semibold tracking-[-0.02em] transition-colors duration-500", on ? "text-white" : "text-[#aaa5d6]")}>{s.title}</p>
                  <p className={cn("mt-0.5 text-[15px] leading-snug transition-colors duration-500", on ? "text-[#e3dffb]" : "text-[#aaa5d6]")}>{s.body}</p>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-[17px] leading-relaxed text-[#cdc9ec] lg:hidden">Scroll through the window below: it plays one full question, step by step.</p>
        </div>
        <div className="px-4 py-8 md:px-8 lg:col-span-8 lg:flex lg:items-center">
          {/* Phones / tablets: the current step rides above the demo. */}
          <div className="sticky top-16 z-20 -mx-4 mb-4 border-y border-white/15 bg-[#1a1344] px-4 py-3 md:-mx-8 md:px-8 lg:hidden">
            <p className="truncate text-[15px] font-semibold tracking-[-0.01em] text-white">
              <span className="mr-2 text-[#ffe14d]">{step + 1} of {DEMO_STEPS.length}</span>{DEMO_STEPS[step].title}
            </p>
            <p className="mt-1 line-clamp-2 text-[15px] leading-snug text-[#cdc9ec]">{DEMO_STEPS[step].body}</p>
            <div className="mt-2.5 flex gap-1.5">
              {DEMO_STEPS.map((s, i) => <StepBarSegment key={s.title} progress={progress} i={i} />)}
            </div>
          </div>
          <div ref={demoRef} className="w-full">
            <InterviewDemo progress={progress} className="w-full" />
          </div>
        </div>
      </div>
    </Band>
  );
}

/* ------------------------------------------------------------ features */

function Features() {
  return (
    <Band id="features">
      <div className={cn(WIDE, "pb-24 pt-20 md:pb-32 md:pt-28")}>
        <SplitReveal by="lines" className={cn(HEADLINE, "max-w-[16ch]")}>Four engines, one interview.</SplitReveal>
        <FeatureTabs />
      </div>
    </Band>
  );
}

/* --------------------------------------------------------------- proof */

// Trust is earned with things a visitor can check, not adjectives. Every
// line here is real and says where to verify it. The one circled number is a
// result; the rest are sizes.
function Proof() {
  const problems = useProblemCount();
  const FACTS = [
    [String(problems), "coding problems with hidden tests", "Each one checked against its tests before it is served. Count read live from the API."],
    ["93", "topics in the prerequisite graph", "Every gap traces back to what you need to learn first."],
    ["0", "ads, trackers or data sold", "Export everything you wrote, or delete the account, from Settings."],
  ];
  return (
    <Band id="proof" tone="paper">
      <div className={cn(WIDE, "py-20 md:py-32")}>
        <SplitReveal by="lines" className={cn(HEADLINE, "max-w-[15ch]")}>Claims you can verify yourself.</SplitReveal>
        <div className="mt-14 grid gap-x-20 gap-y-14 lg:mt-20 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div>
            <p className="relative inline-block px-8 py-6 md:px-12 md:py-8">
              <svg aria-hidden="true" viewBox="0 0 176 136" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                <path d="M96 9 C 142 8, 170 34, 167 70 C 163 109, 122 129, 80 126 C 36 123, 7 101, 10 66 C 13 30, 52 8, 112 15" fill="none" stroke="#cf1f3c" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </svg>
              <span className="relative whitespace-nowrap font-headline text-[76px] font-extrabold leading-none tracking-[-0.05em] tabular-nums sm:text-[128px]">36 / 36</span>
            </p>
            <p className="mt-6 font-headline text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">prompt-injection attacks caught in testing</p>
            <p className="mt-3 max-w-[46ch] text-[18px] leading-relaxed text-[#55537a]">Our own test: 12 ways of talking the AI grader into a higher score, tried on weak answers. All 36 were caught and scored zero. The method, the results and what is not measured yet are in the README.</p>
          </div>
          <dl className="grid content-start gap-10">
            {FACTS.map(([n, what, how]) => (
              <div key={what} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-5 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <dd className="row-span-2 font-headline text-[56px] font-extrabold leading-[0.9] tracking-[-0.04em] tabular-nums text-[#5a3fd6] sm:text-[76px]">{n}</dd>
                <dt className="font-headline text-[20px] font-bold leading-tight tracking-[-0.015em] sm:text-[23px]">{what}</dt>
                <dd className="mt-1.5 text-[16px] leading-relaxed text-[#55537a]">{how}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="mt-16 text-[17px] text-[#55537a]">
          The whole product is open source, built by one engineer.{" "}
          <a href="https://github.com/adhi2801/Interview-Coach-AI" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#1b1938] underline decoration-[#5a3fd6] decoration-2 underline-offset-4">Read every line on GitHub</a>
        </p>
      </div>
    </Band>
  );
}
