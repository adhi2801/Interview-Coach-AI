// "How it's built": the engineering story that used to sit on the landing
// page — the request paths and the build log — for anyone who wants to look
// under the hood. The landing page itself stays about the product.

import React from "react";
import { ArrowLeft } from "lucide-react";
import SmoothScroll from "../components/fx/SmoothScroll";
import { FOCUS, Mark, PageIntro } from "../components/app/chrome-base";
import { FRAME } from "../components/app/frame";
import { BuildLog, Footer, Stack } from "./landing/LowerSections";
import { cn } from "../lib/utils";

export default function About({ onGoBack, onNavigatePrivacy, onNavigateTerms }) {
  return (
    <div className="relative min-h-screen overflow-x-clip desk font-sans text-white selection:bg-indigo-500/40">
      <SmoothScroll />
      <header className="sticky top-0 z-40 bg-[#17103d]">
        <div className={cn(FRAME, "flex h-16 max-w-[1400px] items-center justify-between px-5 md:px-8")}>
          <button type="button" onClick={onGoBack} className={cn("flex items-center gap-3 rounded", FOCUS)}>
            <Mark />
            <span className="text-[17px] font-semibold tracking-tight">InterviewCoach</span>
          </button>
          <button type="button" onClick={onGoBack} className={cn("flex items-center gap-1.5 text-[16px] text-[#e3dffb] transition-colors hover:text-white", FOCUS)}>
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
        </div>
      </header>
      <PageIntro title="How it's built" frameClassName="max-w-[1400px]"
        subtitle="A FastAPI service, PostgreSQL, Redis, Claude for questions and scoring, and Judge0 for running code. This is how a request moves through it, and what broke along the way." />
      <main>
        <Stack />
        <BuildLog />
      </main>
      <Footer nav={[]} onNavigatePrivacy={onNavigatePrivacy} onNavigateTerms={onNavigateTerms} />
    </div>
  );
}
