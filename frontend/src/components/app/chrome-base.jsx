// frontend/src/components/app/chrome-base.jsx
//
// The parts of the app frame that need no animation library: the chrome
// context, focus ring, section list, logo mark, the lit-room backdrop and the
// page heading band (its entrance is a CSS animation, .page-intro-rise).
// Signed-out pages (login, legal, about) import from here, so they never
// download Motion; AppChrome.jsx re-exports all of it.

import { createContext } from "react";
import { cn } from "../../lib/utils";
import { FRAME } from "./frame";
import LogoMark from "./LogoMark";
import "../../styles/desk.css";

export const AppChromeContext = createContext({ user: null, onLogout: null, openPalette: null });

export const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-black";

export const APP_NAV = [
  { to: "/", label: "Overview", match: (p) => p === "/" },
  { to: "/setup", label: "Interview", match: (p) => p.startsWith("/setup") },
  { to: "/coding", label: "Coding", match: (p) => p.startsWith("/coding") },
  { to: "/study-plan", label: "Knowledge graph", match: (p) => p.startsWith("/study-plan") },
  { to: "/replay", label: "Sessions", match: (p) => p.startsWith("/replay") },
  { to: "/settings", label: "Settings", match: (p) => p.startsWith("/settings") },
];

export function Mark({ className }) {
  return <LogoMark size={28} className={cn("shrink-0", className)} />;
}

export function RoomBackdrop() {
  return (
    <div aria-hidden="true" className="room pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <span className="room-light room-light--indigo" />
      <span className="room-light room-light--violet" />
      <span className="room-light room-light--teal" />
      <div className="room-grain" />
    </div>
  );
}

// The heading band at the top of a page: title, one sentence, and an
// optional aside (usually the page's main action).
export function PageIntro({ title, subtitle, aside, children, className, frameClassName }) {
  return (
    <section className={cn("relative", className)}>
      <div className={cn(FRAME, "relative", frameClassName)}>
        <div className="relative flex flex-col gap-6 px-5 pb-8 pt-10 md:px-8 md:pb-10 md:pt-14 lg:flex-row lg:items-end lg:justify-between">
          {/* The page's one entrance: the title surfaces from behind the glass. */}
          <div className="page-intro-rise min-w-0 max-w-3xl">
            <h1 className="text-balance font-headline text-[42px] font-extrabold leading-[0.98] tracking-[-0.04em] text-white md:text-[68px]">{title}</h1>
            {subtitle && <p className="mt-4 max-w-[58ch] text-pretty text-[17px] leading-relaxed text-[#e3dffb] md:text-[19px]">{subtitle}</p>}
          </div>
          {aside && <div className="shrink-0">{aside}</div>}
        </div>
        {children}
      </div>
    </section>
  );
}

// A framed band for page content, matching the landing's Section.
export function Frame({ children, className, innerClassName }) {
  return (
    <div className={cn("relative", className)}>
      <div className={cn(FRAME, "relative", innerClassName)}>{children}</div>
    </div>
  );
}

// Spec-sheet stat cell.
export function Stat({ value, label, className }) {
  return (
    <div className={cn("px-5 py-5 md:px-7", className)}>
      <p className="font-headline text-4xl font-extrabold tabular-nums tracking-[-0.04em] text-white md:text-5xl">{value}</p>
      <p className="mt-1 text-[15px] text-[#cdc9ec]">{label}</p>
    </div>
  );
}
