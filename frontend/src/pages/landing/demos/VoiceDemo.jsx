// frontend/src/pages/landing/demos/VoiceDemo.jsx
//
// The voice tab: answer one question out loud and see your own pace and
// filler words, counted by the app's rules. Where the browser can't turn
// speech into text, or the visitor would rather not talk, a written sample
// goes through the same counting.

import React, { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { cn } from "../../../lib/utils";
import { FAST, SLOW, countWords, markFillers, paceNote, paceOf } from "./speech";
import { canListen, useVoice } from "./useVoice";

const SAMPLE = {
  text: "Um, so, the bug was a payment that got charged twice. It was, like, one in ten thousand, so nobody could reproduce it. I basically, uh, added a request ID to every call and found two retries racing. So we made the charge safe to repeat, and it never came back.",
  seconds: 19,
};

const PROBLEMS = {
  denied: "The microphone is blocked for this site. Allow it in the address bar, or use the sample.",
  quiet: "I didn't hear anything. Try again a little closer to the microphone.",
  failed: "This browser couldn't turn speech into text just now. The sample shows what you'd get.",
};

// A line of ink that moves with your voice, newest sound at the right.
function VoiceLine({ level, live }) {
  const canvas = useRef(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el.getContext("2d");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const heights = new Array(72).fill(0.04);
    let frame = 0;
    let last = 0;
    const draw = (now) => {
      if (live && !still) frame = requestAnimationFrame(draw);
      if (now - last < 45) return;
      last = now;
      if (live) { heights.shift(); heights.push(Math.max(0.04, level.current)); }
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = el.clientWidth * ratio;
      const h = el.clientHeight * ratio;
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#ffe14d";
      const step = w / heights.length;
      heights.forEach((v, i) => {
        const tall = Math.max(4 * ratio, v * h);
        ctx.beginPath();
        ctx.roundRect(i * step + step * 0.2, (h - tall) / 2, step * 0.6, tall, step * 0.3);
        ctx.fill();
      });
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [level, live]);
  return <canvas ref={canvas} aria-hidden="true" className="h-20 w-full sm:h-24" />;
}

// 40 to 220 words a minute, with the range the app leaves alone marked.
const place = (wpm) => `${Math.min(100, Math.max(0, ((wpm - 40) / 180) * 100))}%`;

function Result({ text, seconds, mine }) {
  const parts = markFillers(text);
  const fillers = parts.filter((p) => p.filler).length;
  const words = countWords(text);
  // Too short a clip gives a meaningless pace, so the app's own minimum: 10 words.
  const wpm = words >= 10 ? paceOf(words, seconds) : null;
  return (
    <div className="flex h-full flex-col overflow-y-auto rounded-xl bg-[#f4f5fb] p-5 text-[#1b1938] shadow-[0_30px_70px_-28px_rgb(4_0_30/0.9)] sm:p-7">
      <p className="font-headline text-[26px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[34px]">
        {wpm ? `${wpm} words a minute, ` : `${words} words, `}{fillers === 0 ? "no fillers." : `${fillers} filler${fillers === 1 ? "" : "s"}.`}
      </p>
      {wpm ? (
        <div className="mt-5">
          <div aria-hidden="true" className="relative h-3 rounded-full bg-[#1b1938]/12">
            <span className="absolute inset-y-0 rounded-full bg-[#5a3fd6]/35" style={{ left: place(SLOW), right: `calc(100% - ${place(FAST)})` }} />
            <span className="absolute -inset-y-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#1b1938]" style={{ left: place(wpm) }} />
          </div>
          <p className="mt-2.5 text-[16px] text-[#55537a]">{paceNote(wpm)}</p>
        </div>
      ) : <p className="mt-3 text-[16px] text-[#55537a]">Say a few sentences to get your pace.</p>}
      <p className="mt-5 [font-family:var(--script)] text-[19px] leading-[1.6] sm:text-[21px] xl:text-[24px]">
        {parts.map((p, i) => (p.filler ? <mark key={i} className="bg-[#ffe14d] px-0.5 text-[#1b1938]">{p.text}</mark> : <span key={i}>{p.text}</span>))}
      </p>
      {mine && <p className="mt-auto pt-4 text-[15px] leading-snug text-[#55537a]">Browsers often leave “um” out of their text, so your count may be low. The app uses its own transcriber, set up to keep them.</p>}
    </div>
  );
}

// Fillers are marked as the words arrive; pace needs the finished clip.
function Hearing({ text, live }) {
  const parts = markFillers(text);
  const fillers = parts.filter((p) => p.filler).length;
  return (
    <div className="flex h-full flex-col rounded-xl bg-[#f4f5fb] p-5 text-[#1b1938] shadow-[0_30px_70px_-28px_rgb(4_0_30/0.9)] sm:p-7">
      <dl className="flex gap-10">
        {[["Fillers", fillers], ["Words", countWords(text)]].map(([name, n]) => (
          <div key={name}>
            <dt className="text-[15px] text-[#55537a]">{name}</dt>
            <dd className="font-headline text-[44px] font-extrabold leading-none tracking-[-0.03em] tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 min-h-0 flex-1 overflow-y-auto text-[20px] leading-[1.6] [font-family:var(--script)] xl:text-[23px]">
        {text ? parts.map((p, i) => (p.filler ? <mark key={i} className="bg-[#ffe14d] px-0.5 text-[#1b1938]">{p.text}</mark> : <span key={i}>{p.text}</span>))
          : <span className="text-[#6b6990]">{live ? "Listening. Start whenever you like." : "Your words appear here while you talk, with every um, like and basically marked."}</span>}
      </p>
    </div>
  );
}

export default function VoiceDemo() {
  const { status, text, seconds, level, start, stop } = useVoice();
  const [sample, setSample] = useState(false);
  const live = status === "listening" || status === "asking";
  const result = sample ? SAMPLE : status === "done" ? { text, seconds, mine: true } : null;

  return (
    <div className="grid gap-5 lg:h-[clamp(24rem,calc(100svh-18rem),30rem)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)] lg:gap-10">
    <div className="flex flex-col justify-between">
      <div>
        <p className="text-[16px] text-[#e3dffb]">{live ? "Answer out loud" : "Your question"}</p>
        <p className="mt-2 text-balance font-headline text-[30px] font-extrabold leading-[1.05] tracking-[-0.03em] text-white sm:text-[38px]">Tell me about a bug that was hard to find.</p>
      </div>

      <div className="my-4">
        <VoiceLine level={level} live={status === "listening"} />
        <p aria-live="polite" className={cn("mt-3 min-h-[1.7em] text-[17px] leading-relaxed", PROBLEMS[status] ? "font-medium text-[#ffe14d]" : "text-white")}>
          {PROBLEMS[status] || (status === "asking" ? "Your browser is asking to use the microphone." : status === "listening" ? "I'm listening. Press stop when you're done." : "")}
        </p>
      </div>

      <div>
        <div className="flex flex-wrap items-center gap-3">
          {canListen && (live ? (
            <button type="button" onClick={stop} className="flex min-h-14 items-center gap-3 rounded-full bg-white px-7 text-[18px] font-bold text-[#1b1938]"><Square size={16} fill="currentColor" aria-hidden="true" /> Stop and count</button>
          ) : (
            <button type="button" onClick={() => { setSample(false); start(); }} className="flex min-h-14 items-center gap-3 rounded-full bg-[#ffe14d] px-7 text-[18px] font-bold text-[#1b1938] transition-transform active:scale-[0.97]"><Mic size={20} aria-hidden="true" /> Answer out loud</button>
          ))}
          {!live && <button type="button" onClick={() => setSample(true)} className="min-h-14 rounded-full px-5 text-[17px] font-semibold text-white underline decoration-white/40 decoration-2 underline-offset-4 hover:decoration-white">Use a sample answer</button>}
        </div>
        {canListen && !live && <p className="mt-4 max-w-[52ch] text-[15px] leading-snug text-[#e3dffb]">Up to 30 seconds. Your browser turns it into text, and some browsers send the sound to their maker to do that. It never reaches us.</p>}
      </div>
    </div>
    {result ? <Result {...result} /> : <Hearing text={live ? text : ""} live={status === "listening"} />}
    </div>
  );
}
