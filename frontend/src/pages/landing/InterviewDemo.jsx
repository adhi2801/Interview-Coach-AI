// frontend/src/pages/landing/InterviewDemo.jsx
//
// The interview room replica (./InterviewWindow) scrubbed by a 0..1 Motion
// value, so the demo section can play it with scroll.

import React, { useState } from "react";
import { useMotionValueEvent } from "motion/react";
import InterviewWindow from "./InterviewWindow";

export { DEMO_STEPS, PH, stepFor } from "./InterviewWindow";

export default function InterviewDemo({ progress, className }) {
  // Quantised so the demo re-renders at most ~300 times over the whole
  // timeline, not on every scroll pixel.
  const [p, setP] = useState(() => progress.get());
  useMotionValueEvent(progress, "change", (v) => {
    const q = Math.round(v * 300) / 300;
    setP((prev) => (prev === q ? prev : q));
  });
  return <InterviewWindow p={p} className={className} />;
}
