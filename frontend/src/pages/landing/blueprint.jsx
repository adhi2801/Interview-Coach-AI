// frontend/src/pages/landing/blueprint.jsx
//
// The structural language of the landing page: a single framed column with
// visible rails, sections separated by hairlines with square markers where
// lines meet, hatched bands as breathing room, and mono section labels.
// Structure is information here — each marker sits on a real boundary.

import React from "react";
import { cn } from "../../lib/utils";

import { FRAME } from "../../components/app/frame";

export { FRAME };

// Small square drawn where a horizontal rule meets a rail.
function Marker({ className }) {
  return <span aria-hidden="true" className={cn("absolute z-10 h-[7px] w-[7px] border border-white/25 bg-[#050507]", className)} />;
}

// A framed section. `rule` draws the top hairline with corner markers.
export function Section({ id, children, className, innerClassName, rule = true, as: Tag = "section", ...rest }) {
  return (
    <Tag id={id} className={cn("relative scroll-mt-20", className)} {...rest}>
      <div className={cn(FRAME, "relative border-x border-white/[0.08]", innerClassName)}>
        {rule && (
          <>
            <span aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-white/[0.08]" />
            <Marker className="-left-[4px] -top-[4px]" />
            <Marker className="-right-[4px] -top-[4px]" />
          </>
        )}
        {children}
      </div>
    </Tag>
  );
}

// Diagonal hatch band: visual pause between chapters.
export function Hatch({ className }) {
  return (
    <div aria-hidden="true" className={cn("relative", className)}>
      <div
        className={cn(FRAME, "relative h-14 border-x border-t border-white/[0.08]")}
        style={{ backgroundImage: "repeating-linear-gradient(135deg, rgba(255,255,255,0.07) 0 1px, transparent 1px 11px)" }}
      >
        <Marker className="-left-[4px] -top-[4px]" />
        <Marker className="-right-[4px] -top-[4px]" />
      </div>
    </div>
  );
}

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
export const HEADLINE = "font-headline font-extrabold tracking-[-0.04em] leading-[0.96] text-balance text-[42px] sm:text-[60px] lg:text-[76px]";

export function Band({ id, tone = "room", children, className }) {
  return <section id={id} className={cn("on-desk relative scroll-mt-16", TONES[tone], className)}>{children}</section>;
}
