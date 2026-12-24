// frontend/src/components/app/AuthShell.jsx
//
// The signed-out account pages (log in, sign up, forgot and reset password):
// the heading on the dark desk, the form on a sheet of paper beside it. Plus the form pieces they share.

import React, { useState } from "react";
import { AlertTriangle, ArrowLeft, Eye, EyeOff } from "lucide-react";
import api, { saveAuth } from "../../lib/api";
import { cn } from "../../lib/utils";
import { FOCUS, Mark } from "./chrome-base";

export default function AuthShell({ title, intro, onBackToHome, footer, children }) {
  return (
    <div className="desk flex min-h-screen flex-col font-sans text-white selection:bg-indigo-500/40">
      <header className="mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-5 md:px-8">
        <button type="button" onClick={onBackToHome} className={cn("flex items-center gap-3 rounded", FOCUS)}>
          <Mark />
          <span className="text-[18px] font-semibold tracking-tight">InterviewCoach</span>
        </button>
        {onBackToHome && (
          <button type="button" onClick={onBackToHome} className={cn("flex items-center gap-1.5 rounded text-[16px] text-[#e3dffb] hover:text-white", FOCUS)}>
            <ArrowLeft size={16} aria-hidden="true" /> Home
          </button>
        )}
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-x-20 gap-y-10 px-5 pb-20 pt-8 md:px-8 lg:grid-cols-[minmax(0,1fr)_27rem] lg:content-center lg:pt-0">
        <div className="lg:pt-10">
          <h1 className="text-balance font-headline text-[46px] font-extrabold leading-[0.96] tracking-[-0.04em] md:text-[76px]">{title}</h1>
          {intro && <p className="mt-5 max-w-[34ch] text-[18px] leading-relaxed text-[#e3dffb] md:text-[21px]">{intro}</p>}
        </div>
        <div className="sheet">
          <div className="sheet-face px-6 py-8 sm:px-9 sm:py-10">
            {children}
            {footer && <div className="mt-8 border-t border-[#1b1938]/15 pt-6 text-[16px] text-[#55537a]">{footer}</div>}
          </div>
        </div>
      </main>
    </div>
  );
}

export const inputClass =
  "w-full rounded-lg border border-[#1b1938]/35 bg-white px-3.5 py-3 text-[17px] text-[#1b1938] placeholder:text-[#77759a] focus:border-[#5a3fd6] focus:outline-none focus:ring-2 focus:ring-[#5a3fd6]/40 aria-[invalid=true]:border-[#b3202f]";

export function Field({ id, label, hint, children }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[16px] text-[#55537a]">{label}</label>
      {children}
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-[15px] text-[#55537a]">{hint}</p>}
    </div>
  );
}

export function PasswordInput({ id, value, onChange, autoComplete, placeholder = "••••••••", describedBy, autoFocus }) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const readCaps = (e) => setCapsLock(Boolean(e.getModifierState?.("CapsLock")));
  return (
    <>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} required autoComplete={autoComplete} autoFocus={autoFocus}
          value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={readCaps} onKeyUp={readCaps}
          placeholder={placeholder} aria-describedby={describedBy} className={cn(inputClass, "pr-11")} />
        <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible}
          className={cn("absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#55537a] hover:text-[#1b1938]", FOCUS)}>
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </div>
      {capsLock && (
        <p className="mt-1.5 flex items-center gap-1.5 text-[15px] text-[#8a3a12]"><AlertTriangle size={13} aria-hidden="true" /> Caps Lock is on</p>
      )}
    </>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return <p role="alert" className="border-l-2 border-[#b3202f] pl-3 text-[16px] text-[#b3202f]">{children}</p>;
}

export function SubmitButton({ loading, loadingText, children }) {
  return (
    <button type="submit" disabled={loading}
      className={cn("rounded-full bg-[#1b1938] text-white transition-colors hover:bg-[#3a3570] flex w-full items-center justify-center gap-2 py-3.5 text-[17px] font-semibold disabled:cursor-wait disabled:opacity-70", FOCUS)}>
      {loading && <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
      {loading ? loadingText : children}
    </button>
  );
}

// Try the app without an account: the server makes a guest account that is
// kept 7 days unless the guest adds an email and password in Settings.
export function GuestStart({ onAuth }) {
  const [state, setState] = useState({ busy: false, error: "" });

  async function start() {
    setState({ busy: true, error: "" });
    try {
      const res = await api.post("/auth/guest");
      saveAuth(res.data);
      onAuth(res.data.user);
    } catch (err) {
      setState({ busy: false, error: err.message || "Couldn't start a guest session. Try again." });
    }
  }

  return (
    <div className="mt-6 border-t border-[#1b1938]/15 pt-6">
      <button type="button" onClick={start} disabled={state.busy}
        className={cn("w-full rounded-full border border-[#1b1938]/35 py-3.5 text-[17px] font-medium text-[#1b1938] hover:bg-[#1b1938]/[0.07] disabled:cursor-wait disabled:opacity-60", FOCUS)}>
        {state.busy ? "Starting…" : "Try it without an account"}
      </button>
      <p className="mt-2 text-[15px] leading-relaxed text-[#55537a]">
        One short interview, no email needed. Kept for 7 days; add an email in Settings to keep it for good.
      </p>
      <FormError>{state.error}</FormError>
    </div>
  );
}

export function TextLink({ onClick, children }) {
  return (
    <button type="button" onClick={onClick} className={cn("font-medium text-[#1b1938] underline decoration-[#1b1938]/40 underline-offset-4 hover:decoration-[#1b1938]", FOCUS)}>
      {children}
    </button>
  );
}
