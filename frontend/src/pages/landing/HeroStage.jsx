// frontend/src/pages/landing/HeroStage.jsx
//
// The hero's product reveal: the interview room rises out of the dot field,
// tilted back in 3D, and lays flat as it scrolls into view (a CSS
// scroll-driven animation, so no script runs per frame; browsers without it
// show it flat). Inside, one full session plays on a loop: the question
// types in, the answer is spoken, five scores fill, the rating moves and a
// harder follow-up arrives.
//
// The loop runs only while the stage is on screen and the tab is visible,
// starts after the first idle moment (so it never competes with the first
// paint), re-renders at most ~8 times a second, pauses while the page is
// being scrolled (so it never competes with scrolling), and is off under
// reduced motion, which shows the finished session instead.

import React, { useEffect, useRef, useState } from "react";
import InterviewWindow from "./InterviewWindow";

// The hero's session. Different from the demo section's Google round so
// the page shows two interviews, not the same one twice. Example values.
const SESSION = {
  company: "Meta",
  role: "ML Engineer",
  persona: "Hostile",
  context:
    "Reels ranking serves two billion people. A new model wins 1.8% more watch time offline, but a week-long A/B test shows no change at all.",
  constraints: ["40 ms ranking budget at p99", "Features refresh hourly", "No budget to relabel data this quarter"],
  ask: "Why did the offline gain vanish online, and what do you check first?",
  answer:
    "First I'd rule out train-serve skew: log the features the model actually saw in production and diff them against training. If they match, the offline metric is rewarding something users don't feel. Extra watch time on videos that were already going to be watched looks great offline and changes nothing for the person scrolling.",
  scores: [
    ["Technical accuracy", 7.9],
    ["Problem solving", 8.4],
    ["Communication", 7.2],
    ["Culture fit", 7.5],
    ["Confidence", 6.8],
  ],
  eloBefore: 1342,
  eloAfter: 1361,
  followUp: "Skew checks out clean and your manager wants to ship anyway. Do you sign off?",
};

const PLAY_MS = 9000; // one session, question to follow-up
const HOLD_MS = 2600; // the finished session stays up before it replays
const FRAME_MS = 120; // at most ~8 renders a second
const SCROLL_REST_MS = 200; // the loop waits this long after the last scroll

export default function HeroStage() {
  const ref = useRef(null);
  const [p, setP] = useState(0.42); // first paint: mid-answer, already alive

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setP(1);
      return undefined;
    }
    let raf = 0;
    let visible = false;
    let started = false;
    let clock = 0.42 * PLAY_MS; // session time; starts at the first-paint frame
    let last = 0;
    let scrolling = 0;
    const tick = (now) => {
      raf = 0;
      if (scrolling || !visible || document.hidden) return;
      if (now - last >= FRAME_MS) {
        clock = (clock + Math.min(now - last, 250)) % (PLAY_MS + HOLD_MS);
        last = now;
        const next = Math.min(1, clock / PLAY_MS);
        setP(next);
      }
      raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (started && !raf && !scrolling && visible && !document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    const onScroll = () => {
      window.clearTimeout(scrolling);
      scrolling = window.setTimeout(() => {
        scrolling = 0;
        kick();
      }, SCROLL_REST_MS);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const begin = () => {
      started = true;
      kick();
    };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(begin, { timeout: 3000 }) : window.setTimeout(begin, 1200);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      kick();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", kick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(scrolling);
      window.removeEventListener("scroll", onScroll);
      if (window.cancelIdleCallback && window.requestIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      io.disconnect();
      document.removeEventListener("visibilitychange", kick);
    };
  }, []);

  return (
    <div ref={ref} className="hero-stage relative mx-auto w-full max-w-[1120px]" aria-label="Example interview session, playing on a loop" role="img">
      {/* Light under the window: static gradients, no animated blur. */}
      <div aria-hidden="true" className="pointer-events-none absolute -inset-x-[12%] -bottom-[18%] top-[20%] bg-[radial-gradient(50%_45%_at_50%_60%,rgba(99,102,241,0.38),rgba(139,92,246,0.14)_45%,transparent_75%)]" />
      <div className="hero-stage-tilt relative">
        <div aria-hidden="true" className="hero-stage-rim pointer-events-none absolute inset-0 z-10 rounded-2xl" />
        <InterviewWindow p={p} scenario={SESSION} className="hero-stage-window" />
      </div>
    </div>
  );
}
