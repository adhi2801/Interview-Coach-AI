// frontend/src/pages/landing/InterviewDemo.jsx
//
// The interview room replica (./InterviewWindow) driven by a 0..1 Motion
// value, which the demo section plays one step at a time.

import React, { useState } from "react";
import { useMotionValueEvent } from "motion/react";
import InterviewWindow from "./InterviewWindow";

export { DEMO_STEPS, PH } from "./InterviewWindow";

export default function InterviewDemo({ progress, className }) {
  // Quantised so the demo re-renders at most ~300 times over the whole
  // timeline, not on every frame.
  const [p, setP] = useState(() => progress.get());
  useMotionValueEvent(progress, "change", (v) => {
    const q = Math.round(v * 300) / 300;
    setP((prev) => (prev === q ? prev : q));
  });
  return <InterviewWindow p={p} className={className} />;
}
