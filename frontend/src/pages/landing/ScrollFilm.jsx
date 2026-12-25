// frontend/src/pages/landing/ScrollFilm.jsx
//
// One spoken answer, followed from your voice to your next question, as one
// continuous shot. Scroll is the playhead: forward plays, back rewinds.
//
// Two layers share the frame. Light (filmRenderer.js): particles in 3D, for
// the voice, the topic graph and the rating. Paper (this file): the same
// sheet, pen and highlighter as the real debrief, so the middle of the film
// is the product and not a drawing of it. The light settles into the exact
// outline of the paper, then the paper takes over.
//
// The frame is held by CSS `position: sticky` (nothing jumps when a phone's
// address bar moves), and everything on the paper is driven by one number:
// `at`, the chapter the playhead is on, 0 to 5.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, useMotionValue, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { cn } from "../../lib/utils";
import { prefersReducedMotion } from "../../lib/motion";
import { getLenis } from "../../components/fx/SmoothScroll";
import { Band } from "./blueprint";
import { CHAIN, FILM_ELO, FILM_OVERALL, FILM_SCORES } from "./filmShapes";
import { createFilm } from "./filmRenderer";
import "../../styles/desk.css";

const CHAPTERS = [
  { k: "Speak", title: "Answer out loud.", body: "Talk it through as you would in the room. When you stop, your pace and filler words are counted." },
  { k: "Words", title: "Your words, on paper.", body: "Your recording becomes text, so the marking works from what you said." },
  { k: "Marks", title: "Then the pen comes out.", body: "It marks your own sentences: what held up, what needs numbers and what was wrong." },
  { k: "Scores", title: "Five scores, with reasons.", body: "Each part of the answer is scored on its own, and the grader says why in writing." },
  { k: "Gap", title: "It finds the weak spot.", body: "When you miss something, it works backwards through a map of 93 topics to find what to learn first." },
  { k: "Rating", title: "Then it raises the bar.", body: "Your rating moves with every answer, and sets how hard the next question is." },
];
const LAST = CHAPTERS.length - 1;

// The answer, in lines of thought. A piece is [text, mark]; the note is what
// the grader writes beside that line.
const ANSWER = [
  { say: [["So, um, one token bucket per API key, in Redis."], ["A hundred requests a second", "query"], ["each."]], note: "Why 100? Show the maths." },
  { say: [["If Redis goes down I fail open."], ["Blocking a paying customer costs more than a few leaked calls.", "good"]], note: "Good: you said the trade-off." },
  { say: [["For a scraper I'd, uh,"], ["just add more nodes.", "wrong"]], note: "More nodes won't stop a scraper." },
];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const span = (v, a, b) => clamp01((v - a) / (b - a));

// Playhead -> light: each shape holds still for a while before it breaks up.
const HOLD = 0.54;
function held(at) {
  const i = Math.floor(at);
  return Math.min(LAST, i + span(at - i, HOLD / 2, 1 - HOLD / 2));
}

export default function ScrollFilm() {
  const track = useRef(null);
  const host = useRef(null);
  const page = useRef(null);
  const film = useRef(null);
  const input = useRef({ chapter: 0, px: 0, py: 0 });
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);
  const [chapter, setChapter] = useState(0);
  const [stage, setStage] = useState(null);
  const still = prefersReducedMotion();

  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const at = useMotionValue(0);
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    const v = Math.min(LAST, Math.max(0, p * CHAPTERS.length - 0.5));
    at.set(v);
    input.current.chapter = held(v);
    const c = Math.round(v);
    setChapter((was) => (was === c ? was : c));
  });

  // Built a screen before it is needed; drawn only while it is on screen.
  useEffect(() => {
    const el = track.current;
    const warm = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); warm.disconnect(); } }, { rootMargin: "100% 0px" });
    const io = new IntersectionObserver(([e]) => { input.current.on = e.isIntersecting; film.current?.show(e.isIntersecting); });
    warm.observe(el);
    io.observe(el);
    return () => { warm.disconnect(); io.disconnect(); };
  }, []);

  useEffect(() => {
    if (!near) return undefined;
    // The light and the page share one set of coordinates: the light's sheet
    // is measured from the real one.
    const measure = (W, H) => {
      const wide = W >= 1024;
      const box = wide ? { cx: 0.32, cy: 0.02, w: 0.56 * (W / H), h: 0.7, loud: 0.9 } : { cx: 0, cy: 0.36, w: 0.8 * (W / H), h: 0.46, loud: 0.62 };
      const a = host.current.getBoundingClientRect(), b = page.current.getBoundingClientRect();
      box.aspect = W / H;
      box.page = {
        x: (((b.left + b.width / 2 - a.left) / W) * 2 - 1 - box.cx) * (W / H),
        y: 1 - ((b.top + b.height / 2 - a.top) / H) * 2 - box.cy,
        hw: b.width / H,
        hh: b.height / H,
      };
      setStage((s) => {
        const next = { left: ((box.cx + 1) / 2) * 100, top: ((1 - box.cy) / 2) * 100, w: ((box.w * H) / W) * 50, h: box.h * 50 };
        return s && Object.keys(next).every((k) => Math.abs(s[k] - next[k]) < 0.01) ? s : next;
      });
      return box;
    };
    const { width, height } = host.current.getBoundingClientRect();
    measure(width, height);
    film.current = createFilm(host.current, { read: () => input.current, measure, watch: page.current, still, onFail: () => setFailed(true) });
    film.current?.show(input.current.on);
    return () => { film.current?.stop(); film.current = null; };
  }, [near, still]);

  const lean = (e) => {
    if (e.pointerType !== "mouse" || still) return;
    input.current.px = (e.clientX / window.innerWidth) * 2 - 1;
    input.current.py = (e.clientY / window.innerHeight) * 2 - 1;
  };

  const jump = (i) => {
    const el = track.current;
    const top = el.getBoundingClientRect().top + window.scrollY - 64;
    const y = top + ((i + 0.5) / CHAPTERS.length) * (el.offsetHeight - window.innerHeight + 64);
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(y, { duration: 1.2 });
    else window.scrollTo({ top: y, behavior: still ? "auto" : "smooth" });
  };

  return (
    <Band id="film" tone="film">
      <div ref={track} className="relative h-[340svh] lg:h-[360vh]" onPointerMove={lean}>
        <div className="film-stage sticky top-16 h-[calc(100svh-4rem)] overflow-hidden">
          <div ref={host} aria-hidden="true" className="absolute inset-0" />
          <div aria-hidden="true" className="film-shade pointer-events-none absolute inset-0" />

          <div aria-hidden="true">
            <Question at={at} />
            <Page at={at} still={still} wrapRef={page} />
            {stage && <Chain at={at} stage={stage} />}
            {stage && <Climb at={at} stage={stage} drawLine={failed} />}
            <div className="absolute inset-x-5 bottom-[5.5rem] h-[13.5rem] sm:inset-x-8 lg:inset-x-auto lg:bottom-auto lg:left-8 lg:top-1/2 lg:h-0 lg:w-[33%] xl:left-[max(3rem,calc(50%-652px))] xl:w-[430px]">
              {CHAPTERS.map((c, i) => <Caption key={c.k} at={at} i={i} still={still} {...c} />)}
            </div>
          </div>

          <p className="absolute bottom-[4.4rem] left-5 text-[14px] text-[#cdc9ec] sm:left-8 lg:left-auto lg:right-8 xl:right-12">Example answer and scores</p>

          <ol className="sr-only">
            {CHAPTERS.map((c) => <li key={c.k}>{c.title} {c.body}</li>)}
          </ol>

          <nav aria-label="Film chapters" className="absolute inset-x-0 bottom-0 mx-auto max-w-[1400px] px-3 pb-2 sm:px-8 xl:px-12">
            <div className="flex">
              {CHAPTERS.map((c, i) => (
                <button key={c.k} type="button" onClick={() => jump(i)} aria-current={i === chapter ? "step" : undefined}
                  className={cn("group relative flex-1 pb-2 pt-4 text-left text-[14px] font-medium transition-colors duration-300 sm:text-[16px]", i === chapter ? "text-white" : "text-[#aaa5d6] hover:text-white")}>
                  <Segment at={at} i={i} />
                  {c.k}
                </button>
              ))}
            </div>
          </nav>
        </div>
      </div>
    </Band>
  );
}

function Segment({ at, i }) {
  const scaleX = useTransform(at, (v) => clamp01(v + 0.5 - i));
  return (
    <span aria-hidden="true" className="absolute left-0 right-1.5 top-0 h-[4px] overflow-hidden rounded-full bg-white/15">
      <motion.span style={{ scaleX }} className="absolute inset-0 origin-left bg-[#ffe14d]" />
    </span>
  );
}

// In and out with the playhead, so rewinding rewinds the words too.
function Caption({ at, i, title, body, still }) {
  const shown = (v) => (i === 0 ? 1 : span(v, i - 0.5, i - 0.34)) * (i === LAST ? 1 : 1 - span(v, i + 0.36, i + 0.5));
  const opacity = useTransform(at, shown);
  const y = useTransform(at, (v) => (still ? 0 : (v < i ? 1 : -1) * (1 - shown(v)) * 46));
  const visibility = useTransform(at, (v) => (shown(v) > 0.01 ? "visible" : "hidden"));
  return (
    <motion.div style={{ opacity, y, visibility }} className="absolute inset-x-0 top-0 lg:top-auto">
      <div className="lg:-translate-y-1/2">
        <p className="text-balance font-headline text-[38px] font-extrabold leading-[0.95] tracking-[-0.045em] text-white sm:text-[60px] lg:text-[clamp(48px,min(5.2vw,9.8vh),80px)]">{title}</p>
        <p className="mt-3 max-w-[36ch] text-[16px] leading-relaxed text-[#e3dffb] sm:text-[19px] lg:mt-6 lg:text-[20px]">{body}</p>
        {i === 0 && <Facts items={["142 words a minute", "2 filler words"]} />}
        {i === LAST && <Rating at={at} />}
      </div>
    </motion.div>
  );
}

function Facts({ items }) {
  return <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 font-headline text-[18px] font-bold text-[#ffe14d] lg:mt-6 lg:text-[22px]">{items.map((t) => <span key={t}>{t}</span>)}</p>;
}

function Rating({ at }) {
  const value = useTransform(at, (v) => {
    const f = span(v, LAST - 0.45, LAST - 0.05) * (FILM_ELO.length - 1);
    const i = Math.min(FILM_ELO.length - 2, Math.floor(f));
    return String(Math.round(FILM_ELO[i] + (FILM_ELO[i + 1] - FILM_ELO[i]) * (f - i)));
  });
  return <motion.p className="mt-2 font-headline text-[64px] font-extrabold leading-none tracking-[-0.05em] tabular-nums text-[#ffe14d] lg:mt-6 lg:text-[clamp(72px,min(6.6vw,12vh),100px)]">{value}</motion.p>;
}

function Question({ at }) {
  const opacity = useTransform(at, (v) => 1 - span(v, 0.3, 0.52));
  const y = useTransform(at, (v) => -70 * span(v, 0.1, 0.52));
  return (
    <motion.div style={{ opacity, y }} className="absolute inset-x-5 top-8 sm:inset-x-8 lg:left-auto lg:right-[5%] lg:top-[11%] lg:w-[50%]">
      <p className="text-[16px] text-[#cdc9ec] lg:text-[18px]">The interviewer asks</p>
      <p className="mt-2 text-balance font-headline text-[26px] font-bold leading-[1.08] tracking-[-0.025em] text-white sm:text-[36px] lg:text-[44px]">How would you stop one client from flooding a public API?</p>
    </motion.div>
  );
}

/* ---------------------------------------------------------- the paper */

function Page({ at, still, wrapRef }) {
  const sheet = useRef(null);
  const words = useRef([]);
  const shown = useRef(-1);
  // Number every word, so they can land one after another.
  const lines = useMemo(() => {
    let n = 0;
    return ANSWER.map((l) => ({ ...l, say: l.say.map(([text, mark]) => ({ mark, words: text.split(" ").map((w) => ({ w, n: n++ })) })) }));
  }, []);

  const paint = (v) => {
    const total = words.current.length;
    const upTo = Math.round(span(v, 0.86, 1.4) * total);
    if (upTo !== shown.current) {
      words.current.forEach((el, i) => { if (el) el.style.opacity = i < upTo ? 1 : 0; });
      shown.current = upTo;
    }
    const s = sheet.current?.style;
    if (!s) return;
    ANSWER.forEach((_, i) => {
      s.setProperty(`--m${i}`, span(v, 1.58 + i * 0.22, 1.76 + i * 0.22).toFixed(3));
      s.setProperty(`--n${i}`, span(v, 1.7 + i * 0.22, 1.8 + i * 0.22).toFixed(3));
    });
    s.setProperty("--ring", span(v, 2.5, 2.8).toFixed(3));
  };
  useMotionValueEvent(at, "change", (v) => { if (v > 0.5 && v < 3.9) paint(v); });
  useEffect(() => { paint(at.get()); }, [at]);

  const come = (v) => 1 - span(v, 0.58, 0.9), go = (v) => span(v, 3.34, 3.74);
  const opacity = useTransform(at, (v) => 1 - come(v));
  const visibility = useTransform(at, (v) => (v > 0.58 && v < 3.74 ? "visible" : "hidden"));
  const transform = useTransform(at, (v) => {
    if (still) return "none";
    const c = come(v), g = go(v) ** 2, push = span(v, 1.4, 2.4);
    return `perspective(1500px) translate3d(0,calc(${(c * 60).toFixed(1)}px - ${(g * 125).toFixed(2)}svh),${(-c * 260 + push * 50).toFixed(1)}px) rotateX(${(c * 24 - g * 30).toFixed(2)}deg) rotateY(${((1 - push) * -7).toFixed(2)}deg) rotateZ(${(-0.8 + push * 0.5 + g * 7).toFixed(2)}deg)`;
  });

  return (
    <div ref={wrapRef} className="absolute inset-x-5 top-5 sm:inset-x-[12%] lg:inset-x-auto lg:right-[5%] lg:top-1/2 lg:w-[55%] lg:-translate-y-[56%] xl:right-[max(4.5%,calc(50%-652px))] xl:w-[760px]">
      <motion.div ref={sheet} style={{ opacity, visibility, transform }} className="sheet will-change-transform">
        <div className="sheet-face px-5 pb-5 pt-4 sm:px-9 sm:pb-9 sm:pt-8">
          <div className="flex items-start justify-between gap-4">
            <p className="max-w-[22ch] text-balance font-headline text-[19px] font-bold leading-[1.14] tracking-[-0.02em] sm:text-[30px]">How would you stop one client from flooding a public API?</p>
            <p className="relative grid h-[4.4rem] w-[5.8rem] shrink-0 place-items-center sm:h-[6.5rem] sm:w-[8.5rem]">
              <svg viewBox="0 0 176 136" className="absolute inset-0 h-full w-full">
                <path pathLength="1" className="film-ring" d="M96 9 C 142 8, 170 34, 167 70 C 163 109, 122 129, 80 126 C 36 123, 7 101, 10 66 C 13 30, 52 8, 112 15" />
              </svg>
              <span className="film-total hand text-[36px] leading-none sm:text-[54px]">{FILM_OVERALL.toFixed(1)}</span>
            </p>
          </div>
          <div className="mt-3 sm:mt-6">
            {lines.map((l, i) => (
              <div key={l.note} className="grid gap-x-5 sm:grid-cols-[minmax(0,1fr)_10.5rem]">
                <p className="answer-text !text-[16px] !leading-[1.6] sm:!text-[20px] sm:!leading-[1.75] xl:!text-[22px]">
                  {l.say.map((piece, j) => (
                    <React.Fragment key={j}>
                      <span className={piece.mark && `film-mark film-mark--${piece.mark}`} style={piece.mark && { "--m": `var(--m${i})` }}>
                        {piece.words.map(({ w, n }, k) => (
                          <span key={n} ref={(el) => { words.current[n] = el; }} className="film-word">{w}{k < piece.words.length - 1 && " "}</span>
                        ))}
                      </span>{" "}
                    </React.Fragment>
                  ))}
                </p>
                <div className="pb-1.5 sm:border-l-[1.5px] sm:border-[rgb(207_31_60/0.28)] sm:pl-3.5 sm:pt-1">
                  <span className="film-note hand block text-[19px] leading-[1.1] sm:text-[23px]" style={{ "--n": `var(--n${i})` }}>{l.note}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <Scores at={at} still={still} />
      </motion.div>
    </div>
  );
}

// The five scores, clipped over the foot of the page.
function Scores({ at, still }) {
  const come = (v) => span(v, 2.56, 2.84);
  const opacity = useTransform(at, (v) => Math.min(1, come(v) * 2));
  const visibility = useTransform(at, (v) => (v > 2.56 && v < 3.74 ? "visible" : "hidden"));
  const transform = useTransform(at, (v) => (still ? "none" : `translate3d(0,${((1 - come(v)) ** 2 * 220).toFixed(1)}px,0) rotate(${(1.6 + (1 - come(v)) * 9).toFixed(2)}deg)`));
  return (
    <motion.div style={{ opacity, visibility, transform }} className="index-card absolute -bottom-6 right-0 w-[min(100%,21rem)] px-5 pb-4 pt-3 sm:-bottom-24 sm:-right-6 sm:w-[24rem] sm:pb-6">
      <p className="font-headline text-[18px] font-bold">How each part scored</p>
      <ul className="mt-4 grid gap-1.5 sm:gap-2.5">
        {FILM_SCORES.map(([name, score], i) => <Score key={name} at={at} i={i} name={name} score={score} />)}
      </ul>
    </motion.div>
  );
}

function Score({ at, i, name, score }) {
  const scaleX = useTransform(at, (v) => (score / 10) * span(v, 2.64 + i * 0.03, 2.82 + i * 0.03));
  return (
    <li className="grid grid-cols-[1fr_5.5rem_2rem] items-center gap-3 text-[15px] sm:text-[16px]">
      <span>{name}</span>
      <span className="relative h-[8px] overflow-hidden rounded-full bg-[#d3d6ea]"><motion.span style={{ scaleX }} className="absolute inset-0 origin-left bg-[#5a3fd6]" /></span>
      <span className="text-right font-bold tabular-nums">{score.toFixed(1)}</span>
    </li>
  );
}

/* ----------------------------------------- words among the light */

const place = (stage, x, y) => ({ left: `${stage.left + x * stage.w}%`, top: `${stage.top - y * stage.h}%` });

function Chain({ at, stage }) {
  const opacity = useTransform(at, (v) => span(v, 3.72, 3.86) * (1 - span(v, 4.3, 4.44)));
  const visibility = useTransform(at, (v) => (v > 3.72 && v < 4.44 ? "visible" : "hidden"));
  return (
    <motion.div style={{ opacity, visibility }} className="absolute inset-0">
      {CHAIN.map((t, i) => (
        <span key={t.name} style={place(stage, t.x, t.y)} className="absolute">
          <ChainLabel at={at} i={i} name={t.name} />
        </span>
      ))}
    </motion.div>
  );
}

function ChainLabel({ at, i, name }) {
  // Traced backwards: the gap first, then what it rests on.
  const order = CHAIN.length - 1 - i;
  const opacity = useTransform(at, (v) => span(v, 3.74 + order * 0.07, 3.8 + order * 0.07));
  const gap = i === CHAIN.length - 1;
  return (
    <motion.span style={{ opacity }} className={cn("absolute top-5 block -translate-x-1/2 whitespace-nowrap rounded-[4px] px-2.5 py-1 font-headline text-[16px] font-bold lg:top-8 lg:px-3.5 lg:py-1.5 lg:text-[22px]", gap ? "bg-[#ffe14d] text-[#1b1938]" : "bg-[#f4f5fb] text-[#1b1938]")}>
      {gap ? name : `${i + 1}. ${name}`}
    </motion.span>
  );
}

const LO = Math.min(...FILM_ELO) - 16, HI = Math.max(...FILM_ELO) + 22;
function Climb({ at, stage, drawLine }) {
  const opacity = useTransform(at, (v) => span(v, 4.72, 4.92));
  const point = (v, i) => [(i / (FILM_ELO.length - 1) * 2 - 1) * 0.92, ((v - LO) / (HI - LO) * 2 - 1) * 0.72];
  if (!drawLine) return null; // the light draws it
  return (
    <motion.svg style={{ opacity, left: `${stage.left - stage.w}%`, top: `${stage.top - stage.h}%`, width: `${stage.w * 2}%`, height: `${stage.h * 2}%` }} viewBox="-1 -1 2 2" preserveAspectRatio="none" className="absolute">
      <polyline points={FILM_ELO.map((v, i) => { const [x, y] = point(v, i); return `${x},${-y}`; }).join(" ")} fill="none" stroke="#ffe14d" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </motion.svg>
  );
}
