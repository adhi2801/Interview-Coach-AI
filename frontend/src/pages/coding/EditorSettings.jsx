// Text size, wrapping, Vim keys and contrast for the code editor. All but
// contrast belong to this device: a phone wants other text than a desk.
import { useEffect, useId, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { savePreference } from "../../lib/preferences";
import { readSetting, writeSetting } from "../../lib/storage";

const KEY = "ic_editor";
export const SIZES = { least: 12, most: 24 };
const DEFAULTS = { size: 15, wrap: false, vim: false };

export function readEditorSettings() {
  try {
    const { size, wrap, vim } = { ...DEFAULTS, ...JSON.parse(readSetting(KEY, "{}")) };
    return { size: Math.min(SIZES.most, Math.max(SIZES.least, Number(size) || DEFAULTS.size)), wrap: wrap === true, vim: vim === true };
  } catch {
    return DEFAULTS;
  }
}

function Switch({ label, checked, onChange }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[16px] text-white">
      {label}
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-[#ffe14d]" />
    </label>
  );
}

export default function EditorSettings({ settings, onChange, highContrast }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null), button = useRef(null);
  const id = useId();
  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const escape = (e) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", escape); };
  }, [open]);
  const set = (change) => { const next = { ...settings, ...change }; writeSetting(KEY, JSON.stringify(next)); onChange(next); };
  const step = "h-10 w-10 rounded-full border border-white/30 text-[20px] leading-none text-white hover:bg-white/10 disabled:opacity-40";
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} aria-label="Editor settings" title="Editor settings"
        className="flex h-10 w-10 items-center justify-center rounded-lg text-[#e3dffb] hover:bg-white/10 hover:text-white">
        <SlidersHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} role="group" aria-label="Editor settings" className="absolute right-0 top-12 z-50 w-64 rounded-xl border border-white/15 bg-[#241a57] px-4 py-3 shadow-[0_24px_60px_-12px_rgb(4_0_30/0.9)]">
          <div className="flex min-h-11 items-center justify-between text-[16px] text-white">
            Text size
            <span className="flex items-center gap-2">
              <button type="button" className={step} aria-label="Smaller text" disabled={settings.size <= SIZES.least} onClick={() => set({ size: settings.size - 1 })}>−</button>
              <output className="w-6 text-center tabular-nums">{settings.size}</output>
              <button type="button" className={step} aria-label="Larger text" disabled={settings.size >= SIZES.most} onClick={() => set({ size: settings.size + 1 })}>+</button>
            </span>
          </div>
          <Switch label="Wrap long lines" checked={settings.wrap} onChange={(wrap) => set({ wrap })} />
          <Switch label="Vim keys" checked={settings.vim} onChange={(vim) => set({ vim })} />
          <Switch label="High contrast" checked={highContrast} onChange={(on) => savePreference("high_contrast_editor", on)} />
        </div>
      )}
    </div>
  );
}
