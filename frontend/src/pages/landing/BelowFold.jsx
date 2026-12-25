// frontend/src/pages/landing/BelowFold.jsx
//
// Everything on the landing page below the hero. It is its own chunk: the
// hero paints from a small bundle with CSS-only motion, and this (Motion,
// GSAP, Lenis and the scroll-scrubbed demos) mounts when the browser is first
// idle, on the first scroll, or at once when a nav link asks for a section.

import React, { useCallback, useEffect, useRef, useState } from "react";
import { animate, useInView, useMotionValue } from "motion/react";
import SplitReveal from "../../components/fx/SplitReveal";
import ScrollFillText from "../../components/fx/ScrollFillText";
import SmoothScroll, { scrollByAmount } from "../../components/fx/SmoothScroll";
import MotionScope from "../../components/MotionScope";
import { prefersReducedMotion } from "../../lib/motion";
import { cn } from "../../lib/utils";
import { Band, HEADLINE, WIDE } from "./blueprint";
import InterviewDemo, { DEMO_STEPS } from "./InterviewDemo";
import TryQuestion from "./TryQuestion";
import FeatureTabs from "./FeatureTabs";
import ScrollFilm from "./ScrollFilm";
import { useProblemCount } from "./liveCounts";
import { FinalCta, Footer, Graph, Prompts } from "./LowerSections";

const PARTS = 6;

export default function BelowFold({ nav, onAuth, onGetStarted, onNavigatePrivacy, onNavigateTerms, onMounted }) {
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
      {part >= 2 && <DemoSection onAuth={onAuth} />}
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
          className="max-w-[20ch] font-headline text-[36px] font-bold leading-[1.08] tracking-[-0.035em] sm:max-w-[28ch] sm:text-[52px] lg:text-[clamp(44px,min(4.1vw,8vh),68px)]"
          text="Most interview prep is a list of questions and an answer key. Real interviews push back, change direction halfway, and judge how you think out loud. This one does too, then shows you exactly where you fell short."
          accentWords={MANIFESTO_ACCENTS}
          accentClassName="text-[#5a3fd6]"
        />
      </div>
    </Band>
  );
}

/* -------------------------------------------------------- product demo */

const LAST = DEMO_STEPS.length - 1;
// The part of the window each step happens in.
const PARTS_SHOWN = ["ask", "answer", "answer", "scores", "push"];

// Bring a step's part of the window on screen, if it isn't already.
function reveal(section, i, again = true) {
  const part = section?.querySelector(`[data-part="${PARTS_SHOWN[i]}"]`);
  if (!part) return;
  const r = part.getBoundingClientRect();
  const top = window.innerWidth < 1024 ? 156 : 80; // under the header (and the step bar)
  const fits = r.top >= top && r.bottom <= window.innerHeight - 8;
  // Even when it fits, scroll by 0: that stops a wheel movement still gliding.
  const by = fits ? 0 : r.top < top || r.height > window.innerHeight - top ? r.top - top : r.bottom - window.innerHeight + 16;
  // The window can grow or a last bit of wheel can land on the way: look again
  // on arrival, once.
  scrollByAmount(by, again ? () => reveal(section, i, false) : undefined);
}

function SwitchButton({ onClick, children }) {
  return <button type="button" onClick={onClick} className="min-h-12 text-[16px] font-medium text-white underline decoration-white/50 underline-offset-4 hover:decoration-white">{children}</button>;
}

// The visitor's own answer first; a worked example is one press away.
function DemoSection({ onAuth }) {
  const [example, setExample] = useState(false);
  return (
    <Band id="demo">
      {/* Kept while the example shows, so a half-written answer isn't lost. */}
      <div hidden={example}>
        <div className="mx-auto grid max-w-[1480px] grid-cols-1 lg:min-h-[calc(100vh-64px)] lg:grid-cols-12">
          <div className="px-5 pb-8 pt-16 sm:px-8 lg:col-span-4 lg:self-center lg:py-8 xl:pl-12">
            <SplitReveal by="lines" className="text-balance font-headline text-[44px] font-extrabold leading-[0.96] tracking-[-0.04em] sm:text-[60px] lg:text-[clamp(40px,min(3.6vw,7vh),60px)]">
              Answer one. Get it marked.
            </SplitReveal>
            <p className="mt-5 max-w-[36ch] text-[18px] leading-relaxed text-[#e3dffb]">
              A real question and the real grader. You get five scores, marks on your own words and the next question.
            </p>
            <div className="mt-4"><SwitchButton onClick={() => setExample(true)}>See an example first</SwitchButton></div>
          </div>
          <div className="px-4 pb-16 md:px-8 lg:col-span-8 lg:self-center lg:py-8">
            <TryQuestion onAuth={onAuth} />
          </div>
        </div>
      </div>
      {example && <ExampleDemo onTry={() => setExample(false)} />}
    </Band>
  );
}

// One question, five steps, at the visitor's pace. The first step plays when
// the section arrives; after that nothing moves until a step is pressed.
function ExampleDemo({ onTry }) {
  const ref = useRef(null);
  const playing = useRef(null);
  const progress = useMotionValue(0);
  const [step, setStep] = useState(0);
  const inView = useInView(ref, { amount: 0.4, once: true });

  const play = useCallback((i) => {
    const [from, to] = DEMO_STEPS[i].range;
    playing.current?.stop();
    setStep(i);
    // Just short of the next step's start, so its first mark isn't drawn early.
    const end = i === LAST ? 1 : to - 0.004;
    if (prefersReducedMotion()) { progress.set(end); return; }
    progress.set(from);
    playing.current = animate(progress, end, { duration: 0.8 + (to - from) * 9, ease: "linear" });
  }, [progress]);

  // Measured two frames later: pressing Next early fills in the rest of the
  // answer, which pushes the parts below it down.
  const go = (i) => {
    play(i);
    requestAnimationFrame(() => requestAnimationFrame(() => reveal(ref.current, i)));
  };

  useEffect(() => { if (inView) play(0); }, [inView, play]);
  useEffect(() => () => playing.current?.stop(), []);

  const next = (
    <button type="button" onClick={() => go(step === LAST ? 0 : step + 1)} className="flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-[#ffe14d] px-6 text-[16px] font-bold text-[#1b1938] transition-transform active:scale-[0.97]">
      {step === LAST ? "Start again" : "Next"}
    </button>
  );

  return (
      <div ref={ref} className="mx-auto grid max-w-[1480px] grid-cols-1 lg:min-h-[calc(100vh-64px)] lg:grid-cols-12">
        <div className="flex flex-col px-5 pb-6 pt-16 sm:px-8 lg:col-span-4 lg:justify-center lg:py-8 xl:pl-12">
          <SplitReveal by="lines" className="font-headline text-[44px] font-extrabold leading-[0.96] tracking-[-0.04em] sm:text-[60px] lg:text-[clamp(40px,min(3.6vw,7vh),60px)]">
            Walk through one question.
          </SplitReveal>
          <ol className="mt-7 hidden lg:block">
            {DEMO_STEPS.map((s, i) => {
              const on = i === step;
              return (
                <li key={s.title}>
                  <button type="button" aria-current={on ? "step" : undefined} onClick={() => go(i)}
                    className={cn("relative min-h-11 w-full py-2 pl-5 text-left before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:rounded-full before:transition-colors", on ? "before:bg-[#ffe14d]" : "before:bg-white/15 hover:before:bg-white/50")}>
                    <span className={cn("block text-[19px] font-semibold tracking-[-0.02em] transition-colors", on ? "text-white" : "text-[#cdc9ec]")}>{s.title}</span>
                    {on && <span className="mt-0.5 block text-[16px] leading-snug text-[#e3dffb]">{s.body}</span>}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-6 hidden items-center gap-5 lg:flex">{next}<SwitchButton onClick={onTry}>Answer one yourself</SwitchButton></div>
        </div>
        <div className="px-4 pb-14 md:px-8 lg:col-span-8 lg:flex lg:items-center lg:py-3">
          {/* Phones and tablets: the step and its button ride above the demo. */}
          <div className="sticky top-16 z-20 -mx-4 mb-4 flex items-center justify-between gap-4 bg-[#1a1344] px-5 py-3 md:-mx-8 md:px-8 lg:hidden">
            <div aria-live="polite" className="min-w-0">
              <p className="text-[17px] font-semibold tracking-[-0.01em] text-white">{DEMO_STEPS[step].title}</p>
              <p className="mt-0.5 text-[15px] text-[#cdc9ec]">Step {step + 1} of {DEMO_STEPS.length}</p>
            </div>
            {next}
          </div>
          <InterviewDemo progress={progress} className="w-full" />
          <div className="mt-4 lg:hidden"><SwitchButton onClick={onTry}>Answer one yourself</SwitchButton></div>
        </div>
      </div>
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
              <span className="relative whitespace-nowrap font-headline text-[76px] font-extrabold leading-none tracking-[-0.05em] tabular-nums sm:text-[104px]">36 / 36</span>
            </p>
            <p className="mt-6 font-headline text-[26px] font-bold tracking-[-0.02em] md:text-[32px]">prompt-injection attacks caught in testing</p>
            <p className="mt-3 max-w-[46ch] text-[18px] leading-relaxed text-[#55537a]">Our own test: 12 ways of talking the AI grader into a higher score, tried on weak answers. All 36 were caught and scored zero by Claude Sonnet 4.6, in December 2026. The grader now runs on an open model, and the same test on it comes next.</p>
          </div>
          <dl className="grid content-start gap-10">
            {FACTS.map(([n, what, how]) => (
              <div key={what} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-5 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <dd className="row-span-2 font-headline text-[56px] font-extrabold leading-[0.9] tracking-[-0.04em] tabular-nums text-[#5a3fd6] sm:text-[64px]">{n}</dd>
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
