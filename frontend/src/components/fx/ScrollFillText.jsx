// frontend/src/components/fx/ScrollFillText.jsx
//
// A paragraph whose words light up one after another, locked to scroll
// position (and dim again when scrolling back up). Words are split once by
// hand into spans.
//
// GSAP scrubs a single CSS variable, --p (0 -> 1), on the paragraph; each
// word's opacity is computed in CSS from --p and its index --i, the same
// curve as a 0.5 s tween per word with a 0.08 s stagger. One tween instead
// of one per word: ScrollTrigger's refresh used to re-read the computed
// style of every span (forced layout each time), ~1.3 s of main thread on a
// throttled phone when the section mounted.

import React, { useMemo, useRef } from "react";
import { prefersReducedMotion } from "../../lib/motion";
import { gsap, useGSAP } from "../../lib/gsap";

const WORD = 0.5; // seconds each word takes to light up, in timeline units
const STAGGER = 0.08; // seconds between words
// opacity = dim + (1 - dim) * clamp((p * t - stagger * i) / word, 0, 1)
const FILL = `clamp(var(--dim), calc(var(--dim) + (1 - var(--dim)) * (var(--p) * var(--t) - ${STAGGER} * var(--i)) / ${WORD}), 1)`;

export default function ScrollFillText({ text, className, as: Tag = "p", dim = 0.16, accentWords = [], accentClassName = "text-indigo-300" }) {
  const ref = useRef(null);
  const words = useMemo(() => text.split(/\s+/).filter(Boolean), [text]);
  const accents = useMemo(() => new Set(accentWords.map((w) => w.toLowerCase())), [accentWords]);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || prefersReducedMotion()) return;
      gsap.set(el, { "--p": 0 });
      gsap.to(el, {
        "--p": 1,
        ease: "none",
        scrollTrigger: { trigger: el, start: "top 80%", end: "bottom 45%", scrub: 0.6 },
      });
    },
    { scope: ref, dependencies: [text] }
  );

  // --p stays 1 (every word lit) until the effect runs, and for reduced motion.
  const style = { "--p": 1, "--dim": dim, "--t": WORD + STAGGER * Math.max(0, words.length - 1) };

  return (
    <Tag ref={ref} className={className} style={style}>
      {/* The word spans are aria-hidden, and aria-label is ignored on a
          plain paragraph — without this the sentence was invisible to
          screen readers. */}
      <span className="sr-only">{text}</span>
      {words.map((w, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={accents.has(w.replace(/[.,!?]/g, "").toLowerCase()) ? accentClassName : undefined}
          style={{ "--i": i, opacity: FILL }}
        >
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </Tag>
  );
}
