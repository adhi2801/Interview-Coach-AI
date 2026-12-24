// Settings, as one page of sections: profile, how interviews behave, the
// microphone, password and sign-in, your data (download it), and deleting
// the account. Every control
// here changes something real; nothing is decorative.

import { useCallback, useEffect, useState } from "react";
import { Check, Download, LogOut, Pencil, X } from "lucide-react";
import api, { saveAuth } from "../lib/api";
import { AppHeader, Frame, PageIntro } from "../components/app/AppChrome";
import { PREFERENCE_DEFAULTS, updatePreferenceCache } from "../lib/preferences";
import SecurityPanel from "./settings/SecurityPanel";
import MicrophoneCheck from "../components/app/MicrophoneCheck";

const SECTIONS = [
  ["profile", "Profile"], ["interviews", "Interviews"], ["microphone", "Microphone"],
  ["security", "Password and sign-in"], ["data", "Your data"], ["delete", "Delete account"],
];

const PREFERENCES = [
  { key: "live_coaching_telemetry", label: "Live coaching", description: "Show filler words as you type, and your pace after a voice answer. Scoring is the same either way." },
  { key: "high_contrast_editor", label: "High-contrast code editor", description: "Use a high-contrast theme in the coding room." },
];

function Section({ id, title, children }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 border-b border-[#1b1938]/15 py-10 last:border-b-0">
      <h2 id={`${id}-title`} className="mb-6 font-headline text-[30px] font-bold leading-none tracking-[-0.025em] text-[#1b1938]">{title}</h2>
      {children}
    </section>
  );
}

// SecurityPanel renders its parts as cards; inside this page they're plain blocks.
function Block({ children }) {
  return <div className="mb-8 last:mb-0">{children}</div>;
}

function Switch({ checked, onChange, label, description, state }) {
  return (
    <div className="flex items-start justify-between gap-6 py-4">
      <div>
        <p className="text-[17px] text-[#1b1938]">{label}</p>
        <p className="mt-0.5 max-w-lg text-[15px] leading-relaxed text-[#55537a]">{description}</p>
        {state === "error" && <p role="alert" className="mt-1 text-[15px] text-[#b3202f]">Couldn't save that. Try again.</p>}
        <p role="status" className="text-[15px] text-[#0a7547]">{state === "saved" && "Saved."}</p>
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} aria-busy={state === "saving"} onClick={onChange}
        className={`relative mt-0.5 h-8 w-14 shrink-0 rounded-full border transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[#5a3fd6] ${
          checked ? "border-[#5a3fd6] bg-[#5a3fd6]" : "border-[#1b1938]/50 bg-[#1b1938]/[0.07]"}`}>
        <span className={`absolute top-1/2 h-6 w-6 rounded-full -translate-y-1/2 transition-[left] ${checked ? "left-[27px] bg-white" : "left-[3px] bg-[#55537a]"}`} />
      </button>
    </div>
  );
}

function Profile({ profile, onRename, onLogout }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [state, setState] = useState("idle");

  async function save(e) {
    e.preventDefault();
    const name = draft.trim();
    if (!name || name === profile.name) { setEditing(false); return; }
    setState("saving");
    try {
      await onRename(name);
      setEditing(false);
      setState("saved");
    } catch {
      setState("error");
    }
  }

  return (
    <>
      <dl className="grid gap-5 sm:grid-cols-2">
        <div>
          <dt className="text-[15px] text-[#55537a]">Name</dt>
          <dd className="mt-1">
            {editing ? (
              <form onSubmit={save} className="flex items-center gap-2">
                <label className="sr-only" htmlFor="name-input">Name</label>
                <input id="name-input" autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={100}
                  className="w-56 rounded-lg border border-[#1b1938]/55 bg-white px-3 py-1.5 text-[17px] text-[#1b1938] focus:border-[#5a3fd6]" />
                <button type="submit" aria-label="Save name" disabled={state === "saving"} className="p-1.5 text-[#0a7547] hover:text-[#0a7547]"><Check size={16} /></button>
                <button type="button" aria-label="Cancel editing name" onClick={() => setEditing(false)} className="p-1.5 text-[#55537a] hover:text-[#1b1938]"><X size={16} /></button>
              </form>
            ) : (
              <span className="flex items-center gap-2 text-[17px] text-[#1b1938]">
                {profile.name}
                <button type="button" aria-label="Edit name" onClick={() => { setDraft(profile.name); setEditing(true); setState("idle"); }}
                  className="-my-2 grid h-11 w-11 place-items-center text-[#55537a] hover:text-[#1b1938]"><Pencil size={16} /></button>
              </span>
            )}
            {state === "saved" && <span role="status" className="mt-1 block text-[15px] text-[#0a7547]">Saved.</span>}
            {state === "error" && <span role="alert" className="mt-1 block text-[15px] text-[#b3202f]">Couldn't save your name. Try again.</span>}
          </dd>
        </div>
        <div>
          <dt className="text-[15px] text-[#55537a]">Email</dt>
          <dd className="mt-1 text-[17px] text-[#1b1938]">{profile.email}<span className="block text-[15px] text-[#55537a]">You sign in with this.</span></dd>
        </div>
      </dl>
      <p className="mt-6 text-[17px] leading-relaxed text-[#1b1938]">
        Rating <span className="font-semibold tabular-nums text-[#1b1938]">{Math.round(profile.elo_rating).toLocaleString("en-US")}</span>
        {" "}across {profile.total_sessions} {profile.total_sessions === 1 ? "interview" : "interviews"}
        {profile.avg_score != null && <>, averaging <span className="font-semibold tabular-nums text-[#1b1938]">{profile.avg_score.toFixed(1)}</span> out of 10</>}.
        {profile.bracket && <> Your latest role, {profile.bracket.role}, aims for {profile.bracket.low}–{profile.bracket.high} ({profile.bracket.label.replace(" Band", "")}).</>}
      </p>
      <button type="button" onClick={onLogout} className="mt-6 flex items-center gap-2 rounded-full border border-[#1b1938]/35 px-5 py-2.5 text-[16px] text-[#1b1938] hover:bg-[#1b1938]/[0.07]">
        <LogOut size={14} aria-hidden="true" /> Log out of this device
      </button>
    </>
  );
}

function YourData() {
  const [state, setState] = useState({ busy: false, error: "" });

  async function download() {
    setState({ busy: true, error: "" });
    try {
      const res = await api.get("/user/me/export", { timeout: 30000 });
      const url = URL.createObjectURL(new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: "interview-coach-data.json" });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState({ busy: false, error: "" });
    } catch (err) {
      setState({ busy: false, error: err.message || "Couldn't prepare the download. Try again." });
    }
  }

  return (
    <>
      <p className="max-w-xl text-[17px] leading-relaxed text-[#1b1938]">
        Download everything stored about you as one JSON file: your profile, every interview, answer and score, replays and
        coding submissions. Voice is never stored; each recording is turned into text on the server, and only the text is kept.
      </p>
      <p className="mt-3 max-w-xl text-[17px] leading-relaxed text-[#1b1938]">
        It is kept until you delete your account. A guest account is deleted 7 days after it was made.
      </p>
      <button type="button" onClick={download} disabled={state.busy}
        className="mt-5 flex items-center gap-2 rounded-full border border-[#1b1938]/35 px-5 py-2.5 text-[16px] text-[#1b1938] hover:bg-[#1b1938]/[0.07] disabled:opacity-50">
        <Download size={14} aria-hidden="true" /> {state.busy ? "Preparing…" : "Download my data"}
      </button>
      {state.error && <p role="alert" className="mt-2 text-[15px] text-[#b3202f]">{state.error}</p>}
    </>
  );
}

// A guest adds an email and password and keeps everything they did.
function ClaimAccount({ onClaimed }) {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [state, setState] = useState({ busy: false, error: "" });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function claim(e) {
    e.preventDefault();
    setState({ busy: true, error: "" });
    try {
      const res = await api.post("/auth/claim", form);
      saveAuth(res.data);
      onClaimed(res.data.user);
    } catch (err) {
      setState({ busy: false, error: err.message || "Couldn't save the account. Try again." });
    }
  }

  const input = "mt-1 w-full rounded-lg border border-[#1b1938]/55 bg-white px-3 py-2.5 text-[16px] text-[#1b1938] focus:border-[#5a3fd6]";
  return (
    <form onSubmit={claim} className="max-w-md space-y-4">
      <p className="text-[17px] leading-relaxed text-[#1b1938]">
        You're trying Interview Coach as a guest. This account and everything in it is deleted 7 days after it was made
        unless you add an email and password. Nothing you've done is lost when you do.
      </p>
      <label className="block text-[15px] text-[#55537a]">Name
        <input required maxLength={100} autoComplete="name" value={form.name} onChange={set("name")} className={input} />
      </label>
      <label className="block text-[15px] text-[#55537a]">Email
        <input required type="email" autoComplete="email" value={form.email} onChange={set("email")} className={input} />
      </label>
      <label className="block text-[15px] text-[#55537a]">Password
        <input required type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={set("password")} className={input} />
      </label>
      {state.error && <p role="alert" className="text-[15px] text-[#b3202f]">{state.error}</p>}
      <button type="submit" disabled={state.busy} className="rounded-full bg-[#1b1938] text-white transition-colors hover:bg-[#3a3570] px-5 py-2.5 text-[16px] font-semibold disabled:opacity-60">
        {state.busy ? "Saving…" : "Keep my progress"}
      </button>
    </form>
  );
}

function DeleteAccount({ onDeleted }) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState({ busy: false, error: "" });

  async function remove() {
    setState({ busy: true, error: "" });
    try {
      await api.delete("/user/me");
      onDeleted();
    } catch (err) {
      setState({ busy: false, error: err.message || "Couldn't delete the account. Try again." });
    }
  }

  return (
    <>
      <p className="max-w-xl text-[17px] leading-relaxed text-[#1b1938]">
        Deletes your account, every interview and coding submission, your answers and your rating history. This can't be undone.
        If you want a copy, <a href="#data" className="font-medium underline underline-offset-4 hover:text-[#5a3fd6]">download your data</a> first.
      </p>
      {!confirming ? (
        <button type="button" onClick={() => setConfirming(true)} className="mt-5 rounded-full border border-[#b3202f]/60 px-5 py-2.5 text-[16px] text-[#b3202f] hover:bg-[#b3202f]/10">
          Delete my account
        </button>
      ) : (
        <div className="mt-5 max-w-md">
          <label className="block text-[15px] text-[#55537a]" htmlFor="confirm-delete">Type <span className="font-mono text-[#1b1938]">delete</span> to confirm</label>
          <input id="confirm-delete" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off"
            className="mt-1.5 w-full rounded-lg border border-[#1b1938]/55 bg-white px-3 py-2 text-[16px] text-[#1b1938] " />
          {state.error && <p role="alert" className="mt-2 text-[15px] text-[#b3202f]">{state.error}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => { setConfirming(false); setTyped(""); }} className="rounded-full border border-[#1b1938]/35 px-5 py-2.5 text-[16px] text-[#1b1938] hover:bg-[#1b1938]/[0.07]">Cancel</button>
            <button type="button" onClick={remove} disabled={typed.trim().toLowerCase() !== "delete" || state.busy}
              className="rounded-full bg-[#b3202f] px-5 py-2.5 text-[16px] font-medium text-white hover:bg-[#8f1825] disabled:cursor-not-allowed disabled:opacity-40">
              {state.busy ? "Deleting…" : "Delete everything"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function Settings({ onLogout, onGoBack, onProfileUpdate }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState(PREFERENCE_DEFAULTS);
  const [prefState, setPrefState] = useState({});

  const load = useCallback(() => {
    setError("");
    api.get("/user/profile-summary")
      .then((r) => { setProfile(r.data); setPrefs({ ...PREFERENCE_DEFAULTS, ...(r.data.preferences || {}) }); })
      .catch((err) => setError(err.message || "Couldn't load your settings."));
  }, []);
  useEffect(load, [load]);

  async function rename(name) {
    await api.patch("/user/profile", { name });
    setProfile((p) => ({ ...p, name }));
    onProfileUpdate?.({ name });
  }

  async function toggle(key) {
    const next = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: next }));
    setPrefState((s) => ({ ...s, [key]: "saving" }));
    try {
      await api.patch("/user/preferences", { key, value: next });
      updatePreferenceCache(key, next);
      setPrefState((s) => ({ ...s, [key]: "saved" }));
    } catch {
      setPrefs((p) => ({ ...p, [key]: !next }));
      setPrefState((s) => ({ ...s, [key]: "error" }));
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-transparent font-sans text-white">
      <AppHeader back={{ label: "Overview", onClick: onGoBack }} />
      <PageIntro title="Settings" subtitle="Your profile, how interviews behave, your microphone, sign-in, and your data." />

      <Frame className="flex-1" innerClassName="px-5 pb-20 md:px-8">
        <div className="grid gap-x-12 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <nav aria-label="Settings sections" className="hidden lg:block">
            <ul className="sticky top-24 space-y-1">
              {SECTIONS.filter(([id]) => !(profile?.is_guest && id === "security")).map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className={`block rounded-lg px-4 py-2.5 text-[17px] transition-colors hover:bg-white/10 ${id === "delete" ? "text-[#ffb3a1]" : "text-white"}`}>{label}</a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="on-desk min-w-0">
            <div className="sheet"><div className="sheet-face px-5 py-2 sm:px-10">
            {error ? (
              <div className="px-5 py-16 md:px-8">
                <p className="text-[17px] text-[#55537a]">{error}</p>
                <button type="button" onClick={load} className="mt-4 rounded-full border border-[#1b1938]/35 px-5 py-2.5 text-[16px] text-[#1b1938] hover:bg-[#1b1938]/[0.07]">Try again</button>
              </div>
            ) : !profile ? (
              <div aria-busy="true" aria-label="Loading your settings" className="space-y-px p-8">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse bg-[#1b1938]/[0.07]" />)}</div>
            ) : (
              <>
                {profile.is_guest ? (
                  <Section id="profile" title="Keep your progress">
                    <ClaimAccount onClaimed={(u) => { onProfileUpdate?.(u); load(); }} />
                  </Section>
                ) : (
                  <Section id="profile" title="Profile"><Profile profile={profile} onRename={rename} onLogout={onLogout} /></Section>
                )}
                <Section id="interviews" title="Interviews">
                  <div className="divide-y divide-[#1b1938]/15">
                    {PREFERENCES.map((p) => (
                      <Switch key={p.key} label={p.label} description={p.description} checked={prefs[p.key] !== false && !!prefs[p.key]}
                        state={prefState[p.key]} onChange={() => toggle(p.key)} />
                    ))}
                  </div>
                </Section>
                <Section id="microphone" title="Microphone"><MicrophoneCheck /></Section>
                {!profile.is_guest && <Section id="security" title="Password and sign-in"><SecurityPanel Card={Block} onLogout={onLogout} /></Section>}
                <Section id="data" title="Your data"><YourData /></Section>
                <Section id="delete" title="Delete account"><DeleteAccount onDeleted={onLogout} /></Section>
              </>
            )}
            </div></div>
          </div>
        </div>
      </Frame>
    </div>
  );
}
