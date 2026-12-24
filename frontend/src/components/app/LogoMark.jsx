// frontend/src/components/app/LogoMark.jsx
//
// The mark: the loop a grader draws around a sentence, left open as a C, with
// a speech bubble's tail. Inside it stands an I, one upright stroke of
// highlighter that doubles as the text cursor waiting for your answer.
//
//   <LogoMark />  the mark alone
//   <Logo />      the mark and the name; every header uses this one
//
// motion="draw" writes it once; motion="wait" repeats it (loading). Inside a
// link or button the I blinks like a cursor on hover and focus. The CSS is
// under "Logo" in index.css.

import React from "react";
import { cn } from "../../lib/utils";
import { LOGO, LOGO_TONES } from "./logoShapes";

export default function LogoMark({ size = 28, tone = "room", motion, className }) {
  const shape = size <= 24 ? LOGO.small : LOGO.regular;
  const { line, bar } = LOGO_TONES[tone];
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" data-motion={motion} className={cn("logo-mark shrink-0", className)}>
      <path className="logo-loop" pathLength="1" d={shape.loop} stroke={line} strokeWidth={shape.weight} strokeLinecap="round" />
      <path className="logo-tail" d={shape.tail} fill={line} stroke={line} strokeWidth="0.8" strokeLinejoin="round" />
      <path className="logo-bar" d={shape.bar} fill={bar} stroke={bar} strokeWidth="0.8" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ size = 32, tone, motion, className, nameClassName }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-headline text-[20px] font-extrabold leading-none tracking-[-0.035em]", className)}>
      <LogoMark size={size} tone={tone} motion={motion} />
      <span className={nameClassName}>InterviewCoach</span>
    </span>
  );
}
