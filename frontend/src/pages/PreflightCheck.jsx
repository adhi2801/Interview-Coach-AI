import React, { useState } from "react";
import { Check, Keyboard, Play } from "lucide-react";
import { COMPANIES } from "../constants/companies";
import { AppHeader, Frame, FOCUS, PageIntro } from "../components/app/AppChrome";
import MicrophoneCheck from "../components/app/MicrophoneCheck";
import { cn } from "../lib/utils";

// Between setup and the interview: a chance to check the microphone before
// answering by voice. Voice is optional — every answer can be typed — so
// neither button waits on the microphone.
export default function PreflightCheck({ onReady, onSkip, sessionData }) {
  const [heard, setHeard] = useState(false);

  const company = sessionData?.company
    ? COMPANIES.find((c) => c.id === sessionData.company.toLowerCase())?.name || sessionData.company
    : null;
  const brief = company && sessionData?.role
    ? `Your ${company} ${sessionData.role} interview${sessionData.persona ? ` with the ${sessionData.persona} interviewer` : ""} is ready.`
    : "Your interview is ready.";

  return (
    <div className="relative min-h-screen overflow-x-clip bg-transparent font-sans text-slate-100 selection:bg-indigo-500/40">
      <AppHeader />
      <PageIntro
        title="Check your microphone"
        subtitle={`${brief} You can answer by voice or by typing; by voice, the live coach also tracks your pace and filler words.`}
      />
      <Frame>
        <div className="grid gap-x-16 gap-y-12 px-5 pb-20 pt-2 md:px-8 lg:grid-cols-2 lg:items-start">
          <div className="lg:order-2">
          <MicrophoneCheck autoStart onHeard={() => setHeard(true)} />

          </div>
          <div className="on-desk">
          <div className="sheet"><div className="sheet-face px-6 py-8 sm:px-9 sm:py-10">
            <p className="text-[16px] text-[#55537a]">Say something like</p>
            <p className="mt-3 text-balance text-[27px] leading-[1.35] [font-family:var(--script)] sm:text-[34px]">“I'd start by clarifying the requirements and the expected load.”</p>
          </div></div>
          <p role="status" className={cn("mt-8 flex items-center gap-2 text-[17px]", heard ? "text-emerald-300" : "text-[#cdc9ec]")}>
            {heard ? <><Check size={18} aria-hidden="true" /> We can hear you.</> : "The level bar should move while you speak."}
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={onReady}
              className={cn("btn-liquid flex items-center justify-center gap-2 rounded-full px-7 py-4 text-[16px] font-semibold", FOCUS)}>
              <Play size={14} aria-hidden="true" /> Start the interview
            </button>
            <button type="button" onClick={onSkip}
              className={cn("flex items-center justify-center gap-2 rounded-full border border-white/30 px-6 py-4 text-[16px] font-medium text-white transition-colors hover:bg-white/10", FOCUS)}>
              <Keyboard size={15} aria-hidden="true" /> Skip, I'll type my answers
            </button>
          </div>
          </div>
        </div>
      </Frame>
    </div>
  );
}
