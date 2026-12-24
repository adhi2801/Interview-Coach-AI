// frontend/src/components/app/LegalPage.jsx
//
// Privacy and Terms: the document on one sheet of paper, with its contents
// beside it on desktop.

import React, { useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { cn } from "../../lib/utils";
import { prefersReducedMotion } from "../../lib/motion";
import { FRAME } from "./frame";
import { FOCUS, Mark, PageIntro } from "./chrome-base";

export default function LegalPage({ title, intro, sections, meta, copyTitle, onGoBack }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    const text = sections.map((s) => `${s.title}\n${s.body}`).join("\n\n");
    navigator.clipboard
      .writeText(`${copyTitle}\n\n${text}\n\n${meta}`)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  }

  const anchor = (i) => `clause-${i + 1}`;

  return (
    <div className="desk relative min-h-screen overflow-x-clip font-sans text-white selection:bg-indigo-500/40">
      <header className="sticky top-0 z-40 bg-[#17103d]">
        <div className={cn(FRAME, "flex h-16 items-center justify-between px-5 md:px-8")}>
          <button onClick={onGoBack} className={cn("flex items-center gap-3 rounded", FOCUS)}>
            <Mark />
            <span className="text-[17px] font-semibold tracking-tight">InterviewCoach</span>
          </button>
          <button onClick={onGoBack} className={cn("flex items-center gap-1.5 rounded text-[16px] text-[#e3dffb] transition-colors hover:text-white", FOCUS)}>
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
        </div>
      </header>

      <PageIntro title={title} subtitle={intro} />

      <div className={cn(FRAME, "grid gap-x-12 px-5 pb-24 md:px-8 lg:grid-cols-[14rem_minmax(0,1fr)]")}>
        <nav aria-label="Contents" className="hidden lg:block">
          <ol className="sticky top-24 space-y-1">
            {sections.map((s, i) => (
              <li key={s.title}>
                <a
                  href={`#${anchor(i)}`}
                  onClick={(e) => { e.preventDefault(); document.getElementById(anchor(i))?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" }); }}
                  className={cn("block rounded-lg px-4 py-2.5 text-[17px] text-white transition-colors hover:bg-white/10", FOCUS)}
                >
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="sheet">
          <div className="sheet-face px-6 py-8 sm:px-12 sm:py-14">
            {sections.map((s, i) => (
              <section key={s.title} id={anchor(i)} className="mb-12 scroll-mt-24">
                <h2 className="font-headline text-[28px] font-bold leading-tight tracking-[-0.025em]">{s.title}</h2>
                <p className="mt-3 max-w-[64ch] text-[18px] leading-[1.7]">{s.body}</p>
              </section>
            ))}
            <div className="flex flex-col gap-3 border-t border-[#1b1938]/15 pt-6 text-[16px] text-[#55537a] sm:flex-row sm:items-center sm:justify-between">
              <button onClick={handleCopy} className={cn("flex items-center gap-2 rounded hover:text-[#1b1938]", FOCUS)}>
                {copied ? <><Check size={16} className="text-[#0a7547]" /> Copied</> : <><Copy size={16} /> Copy text</>}
              </button>
              <span>{meta}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
