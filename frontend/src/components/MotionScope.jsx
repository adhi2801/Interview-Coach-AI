// frontend/src/components/MotionScope.jsx
//
// Motion's reduced-motion setting for the pages that animate with it. Lazy:
// App wraps the signed-in routes and the landing page in it, so pages that
// never animate (login, signup, legal) do not download Motion at all.

import { MotionConfig } from "motion/react";

export default function MotionScope({ children }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
