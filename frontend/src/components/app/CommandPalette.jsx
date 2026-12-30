// frontend/src/components/app/CommandPalette.jsx
//
// The Ctrl/⌘+K "go to" palette. Its own chunk: App loads it the first time
// the palette opens, so Motion is not on the critical path of any page.

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Search, LayoutGrid, Code2, LogOut, Settings as SettingsIcon, Play, Database, History, Timer } from "lucide-react";

function CommandPalette({ isOpen, onClose, navigate, onLogout }) {
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState(0);

  // Closing puts focus back where it was.
  const opener = useRef(document.activeElement);
  useEffect(() => {
    const el = opener.current;
    return () => { if (el?.isConnected) el.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    if (isOpen) { setSearch(""); setCursor(0); }
  }, [isOpen]);

  const actions = [
    { icon: Play, label: "Start an interview", action: () => navigate("/setup") },
    { icon: Code2, label: "Solve a coding problem", action: () => navigate("/coding") },
    { icon: Timer, label: "Take an aptitude test", action: () => navigate("/aptitude") },
    { icon: LayoutGrid, label: "Overview", action: () => navigate("/") },
    { icon: Database, label: "Knowledge graph", action: () => navigate("/study-plan") },
    { icon: History, label: "Sessions", action: () => navigate("/replay") },
    { icon: SettingsIcon, label: "Settings", action: () => navigate("/settings") },
    { icon: LogOut, label: "Log out", action: () => onLogout(), danger: true },
  ];
  const filteredActions = actions.filter(a => a.label.toLowerCase().includes(search.toLowerCase()));
  const safeCursor = Math.min(cursor, Math.max(0, filteredActions.length - 1));

  function run(action) {
    onClose();
    action.action();
  }

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "Tab") e.preventDefault(); // the arrows move; focus stays in the box
      else if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => (c + 1) % Math.max(1, filteredActions.length)); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => (c - 1 + filteredActions.length) % Math.max(1, filteredActions.length)); }
      else if (e.key === "Enter" && filteredActions[safeCursor]) { e.preventDefault(); run(filteredActions[safeCursor]); }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-9999 flex items-start justify-center pt-[14vh] px-4">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
        className="absolute inset-0 bg-[#0d0926]/75" onClick={onClose} />
      <motion.div
        role="dialog" aria-modal="true" aria-label="Go to"
        initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.99 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="relative w-full max-w-xl overflow-hidden rounded-xl bg-[#f4f5fb] text-[#1b1938] shadow-[0_40px_90px_-20px_rgb(4_0_30/0.9)]"
      >
        <div className="flex items-center border-b border-[#1b1938]/15 px-5">
          <Search size={20} aria-hidden="true" className="mr-3 shrink-0 text-[#55537a]" />
          <input
            autoFocus
            value={search}
            onChange={(e) => { setSearch(e.target.value); setCursor(0); }}
            placeholder="Where to?"
            role="combobox" aria-expanded="true" aria-controls="go-to-list"
            aria-activedescendant={filteredActions.length ? `go-to-${safeCursor}` : undefined}
            aria-label="Search pages and actions"
            className="w-full bg-transparent py-5 text-[20px] font-medium !shadow-none !outline-none placeholder:text-[#6b6990]"
            spellCheck={false}
          />
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2" id="go-to-list" role="listbox" aria-label="Pages and actions" data-lenis-prevent>
          {filteredActions.length === 0 ? (
            <p className="px-3 py-8 text-center text-[16px] text-[#55537a]">Nothing called “{search}”. Try “coding” or “sessions”.</p>
          ) : (
            filteredActions.map((action, i) => {
              const selected = i === safeCursor;
              return (
                <button key={action.label} id={`go-to-${i}`} type="button" tabIndex={-1} role="option" aria-selected={selected}
                  onMouseEnter={() => setCursor(i)} onClick={() => run(action)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-left text-[17px] font-medium outline-none ${selected ? (action.danger ? "bg-[#cf1f3c] text-white" : "bg-[#1b1938] text-white") : action.danger ? "text-[#b3152f]" : ""}`}>
                  <action.icon size={18} aria-hidden="true" className="opacity-80" />
                  {action.label}
                </button>
              );
            })
          )}
        </div>
        <p className="hidden border-t border-[#1b1938]/15 px-5 py-3 text-[14px] text-[#55537a] sm:block">↑ ↓ to move, Enter to open, Esc to close</p>
      </motion.div>
    </div>
  );
}


export default function CommandPaletteLayer({ open, ...props }) {
  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && <CommandPalette isOpen={open} {...props} />}
      </AnimatePresence>
    </MotionConfig>
  );
}
