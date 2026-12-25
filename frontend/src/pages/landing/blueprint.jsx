// frontend/src/pages/landing/blueprint.jsx
//
// The landing page's bands: full-width sections that change tone, one after
// another, plus the shared headline size and label.

import React from "react";
import { cn } from "../../lib/utils";

// Section label: a small mark and the section's name.
// Section label. Static here so the hero chunk stays free of GSAP; the
// below-the-fold sections use ./ScrambleLabel, which scrambles the text in.
export function Label({ children, className, Text = "span" }) {
  return (
    <div className={cn("flex items-center gap-2.5 text-[13px] font-medium text-indigo-300", className)}>
      <span aria-hidden="true" className="grid grid-cols-2 gap-[2px]">
        <span className="h-[3px] w-[3px] bg-indigo-400" />
        <span className="h-[3px] w-[3px] bg-indigo-400/40" />
        <span className="h-[3px] w-[3px] bg-indigo-400/40" />
        <span className="h-[3px] w-[3px] bg-indigo-400" />
      </span>
      <Text>{children}</Text>
    </div>
  );
}

// Iridescent display text (static gradient — no per-frame repaint).
export function Iridescent({ children, className }) {
  return <span className={cn("text-iridescent", className)}>{children}</span>;
}

// A full-width band of the landing page. `room` is the dark violet desk,
// `paper` the lit sheet (dark text), `film` the darkest, for the light show.
// Neighbouring bands change tone, so each section reads as its own place.
const TONES = {
  room: "bg-[#1a1344] bg-[radial-gradient(70rem_40rem_at_85%_0%,rgb(122_92_255/0.28),transparent_70%),radial-gradient(60rem_40rem_at_0%_100%,rgb(40_96_220/0.2),transparent_70%)] text-white",
  film: "bg-[#0d0926] text-white",
  paper: "bg-[#f4f5fb] text-[#1b1938]",
};
export const WIDE = "mx-auto w-full max-w-[1400px] px-5 sm:px-8 xl:px-12";
export const HEADLINE = "font-headline font-extrabold tracking-[-0.04em] leading-[0.96] text-balance text-[42px] sm:text-[60px] lg:text-[clamp(46px,min(4.4vw,8.4vh),72px)]";

export function Band({ id, tone = "room", children, className }) {
  return <section id={id} className={cn("on-desk relative scroll-mt-16", TONES[tone], className)}>{children}</section>;
}
