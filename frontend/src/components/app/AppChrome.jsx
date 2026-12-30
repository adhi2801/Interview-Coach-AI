// frontend/src/components/app/AppChrome.jsx
//
// The frame every signed-in page shares:
//   AppHeader        — the bar: logo, the six sections in plain words
//                      with the current one marked, rating, account menu
//   PageIntro        — the page's heading band: title, one sentence and an
//                      optional aside (usually the page's main action)
//   RoomBackdrop     — the lit room: soft coloured light behind everything,
//                      still, so nothing moves while someone thinks
//
// Pages get the user, logout and the command palette from AppChromeContext
// (provided once in App), so no page has to thread new props.

import React, { useContext, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, LogOut, Menu, Search, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useTransitionNavigate } from "../../lib/navigation";
import { ease } from "../../lib/motion";
import { cn, MOD_KEY } from "../../lib/utils";
import { FRAME } from "./frame";
import { AppChromeContext, APP_NAV, FOCUS, Logo } from "./chrome-base";

export { AppChromeContext, APP_NAV, FOCUS, Frame, Logo, PageIntro, RoomBackdrop, Stat } from "./chrome-base";


// `children` renders on the right of the bar (page-specific controls).
export function AppHeader({ children, back, frameClassName }) {
  const { user, onLogout, openPalette } = useContext(AppChromeContext);
  const navigate = useTransitionNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => { setOpen(false); setMenu(false); }, [pathname]);
  // The account menu closes on Esc, a click elsewhere, or focus moving on.
  const menuRef = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const away = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false); };
    const esc = (e) => { if (e.key === "Escape") { setMenu(false); menuRef.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  const elo = user?.elo_rating != null ? Math.round(user.elo_rating) : null;

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#17103d] text-white">
      <nav aria-label="App" className={cn(FRAME, "flex h-16 items-center justify-between gap-4 px-4 md:px-8", frameClassName)}>
        <div className="flex min-w-0 items-center gap-3">
          {back && (
            <button onClick={back.onClick} className={cn("mr-1 flex min-h-11 items-center gap-1.5 lg:hidden glass-control rounded-lg px-2.5 py-1.5 text-[14px] text-white/70 transition-colors hover:border-white/30 hover:text-white", FOCUS)}>
              <ArrowLeft size={12} /> {back.label || "Back"}
            </button>
          )}
          <button aria-label="InterviewCoach, go to Overview" onClick={() => navigate("/")} className={cn("flex min-h-11 min-w-11 items-center gap-3 rounded", FOCUS)}>
            <Logo nameClassName="hidden sm:inline" />
          </button>
        </div>

        <ul className="hidden items-center gap-4 lg:flex xl:gap-6">
          {/* What the account menu already has stays out of the bar. */}
          {APP_NAV.filter((n) => !n.inMenu).map((n) => {
            const on = n.match(pathname);
            return (
              <li key={n.to} className="relative">
                <button
                  onClick={() => navigate(n.to)}
                  aria-current={on ? "page" : undefined}
                  className={cn("min-h-11 whitespace-nowrap text-[15px] font-medium transition-colors", on ? "text-white" : "text-[#cdc9ec] hover:text-white", FOCUS)}
                >
                  {n.label}
                </button>
                {on && <motion.span layoutId="app-nav-mark" className="absolute -bottom-[10px] left-0 h-[3px] w-full rounded-full bg-[#ffe14d]" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
              </li>
            );
          })}
        </ul>

        <div className="flex shrink-0 items-center gap-2 md:gap-3">
          {children}
          {openPalette && (
            <button onClick={openPalette} className={cn("hidden min-h-11 min-w-11 items-center justify-center gap-2 glass-control rounded-lg px-2.5 text-[14px] text-[#cdc9ec] transition-colors hover:border-white/30 hover:text-white lg:flex", FOCUS)}>
              <Search size={15} aria-hidden="true" /> <span className="lg:max-xl:sr-only">Search</span> <kbd className="font-sans text-[14px] text-[#cdc9ec] lg:max-xl:hidden">{MOD_KEY}+K</kbd>
            </button>
          )}
          {elo != null && (
            <span className="hidden items-center gap-1.5 px-1 text-[14px] text-[#cdc9ec] sm:flex">
              Rating <span className="text-[14px] font-semibold tabular-nums text-white">{elo.toLocaleString("en-US")}</span>
            </span>
          )}
          <div ref={menuRef} className="relative">
            <button onClick={() => setMenu((m) => !m)} aria-label="Account menu" aria-expanded={menu} className={cn("grid h-11 w-11 place-items-center glass-control rounded-lg bg-white/[0.06] text-[16px] font-semibold text-white hover:bg-white/[0.1]", FOCUS)}>
              {user?.name?.charAt(0)?.toUpperCase() || "U"}
            </button>
            <AnimatePresence>
              {menu && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.2, ease: ease.out }}
                  className="absolute right-0 top-full z-50 mt-3 w-72 overflow-hidden rounded-xl bg-[#f4f5fb] p-1.5 text-[#1b1938] shadow-[0_30px_70px_-16px_rgb(4_0_30/0.9)]"
                >
                  <div className="mb-1.5 border-b border-[#1b1938]/15 px-3 pb-3 pt-2">
                    <p className="truncate font-headline text-[18px] font-bold">{user?.name || "Candidate"}</p>
                    <p className="truncate text-[15px] text-[#55537a]">{user?.is_guest ? "Guest: kept for 7 days" : user?.email || ""}</p>
                  </div>
                  {user?.is_guest && (
                    <button onClick={() => navigate("/settings#profile")} className="w-full rounded-lg bg-[#ffe14d] px-3 py-2.5 text-left text-[16px] font-semibold hover:bg-[#ffd91f]">Keep your progress</button>
                  )}
                  <button onClick={() => navigate("/settings")} className="w-full rounded-lg px-3 py-2.5 text-left text-[16px] font-medium hover:bg-[#1b1938]/[0.08]">Settings</button>
                  {onLogout && (
                    <button onClick={onLogout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[16px] font-medium text-[#b3152f] hover:bg-[#cf1f3c]/10">
                      <LogOut size={13} aria-hidden="true" /> Log out
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <button onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open} className={cn("grid h-11 w-11 place-items-center glass-control rounded-lg text-white lg:hidden", FOCUS)}>
            {open ? <X size={19} /> : <Menu size={19} />}
          </button>
        </div>
      </nav>

      {/* Phones / tablets: the nav drops down as a framed sheet. */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: ease.expo }}
            className="overflow-hidden border-t border-white/[0.08] lg:hidden"
          >
            <ul className={cn(FRAME, "grid grid-cols-2 sm:grid-cols-3")}>
              {APP_NAV.map((n, i) => {
                const on = n.match(pathname);
                return (
                  <li key={n.to} className={cn("border-b border-white/[0.06]", i % 2 === 0 && "border-r sm:border-r-0", "sm:[&:not(:nth-child(3n))]:border-r")}>
                    <button onClick={() => navigate(n.to)} aria-current={on ? "page" : undefined} className={cn("flex w-full items-center gap-2 px-5 py-4 text-left text-[17px] font-medium", on ? "text-white" : "text-[#cdc9ec]")}>
                      <span className={cn("h-1.5 w-1.5", on ? "bg-[#ffe14d]" : "bg-white/20")} /> {n.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

