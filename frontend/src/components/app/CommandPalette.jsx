// frontend/src/components/app/CommandPalette.jsx
//
// The Ctrl/⌘+K "go to" palette. Its own chunk: App loads it the first time
// the palette opens, so Motion is not on the critical path of any page.

import React, { useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Search, LayoutGrid, Code2, LogOut, Settings as SettingsIcon, Play, Database, History } from "lucide-react";

function CommandPalette({ isOpen, onClose, navigate, onLogout }) {
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    if (isOpen) { setSearch(""); setCursor(0); }
  }, [isOpen]);

  const actions = [
    { icon: Play, label: "Start an interview", action: () => navigate("/setup") },
    { icon: Code2, label: "Solve a coding problem", action: () => navigate("/coding") },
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
        className="absolute inset-0 bg-[#04050a]/55 backdrop-blur-[3px]" onClick={onClose} />
      <motion.div
        role="dialog" aria-modal="true" aria-label="Go to"
        initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.99 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="glass relative w-full max-w-lg overflow-hidden rounded-2xl"
      >
        <div className="flex items-center border-b border-white/[0.08] px-4">
          <Search size={16} aria-hidden="true" className="mr-3 text-white/50" />
          <input
            autoFocus
            value={search}
            onChange={(e) => { setSearch(e.target.value); setCursor(0); }}
            placeholder="Go to…"
            aria-label="Search pages and actions"
            className="w-full bg-transparent py-4 text-[16px] text-white outline-none placeholder-white/40"
            spellCheck={false}
          />
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-1.5" role="listbox" aria-label="Pages and actions" data-lenis-prevent>
          {filteredActions.length === 0 ? (
            <p className="px-3 py-8 text-center text-[14px] text-white/55">Nothing matches “{search}”.</p>
          ) : (
            filteredActions.map((action, i) => {
              const selected = i === safeCursor;
              return (
                <button key={action.label} type="button" role="option" aria-selected={selected}
                  onMouseEnter={() => setCursor(i)} onClick={() => run(action)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] outline-none transition-colors ${selected ? (action.danger ? "bg-rose-500/10 text-rose-200" : "bg-white/[0.07] text-white") : action.danger ? "text-rose-200/80" : "text-white/75"}`}>
                  <action.icon size={15} aria-hidden="true" className={action.danger ? "text-rose-300" : "text-white/50"} />
                  {action.label}
                </button>
              );
            })
          )}
        </div>
        <p className="border-t border-white/[0.06] px-4 py-2 text-[12.5px] text-white/50">↑ ↓ to move, Enter to open, Esc to close</p>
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
