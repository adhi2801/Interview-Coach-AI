// Interview setup: three decisions — company, level, interviewer — and a
// brief of what that company's interview is like, then start. Choices are
// remembered for next time. Any company works: known ones have a built-in
// profile, others get one generated on the server. The questions can also be
// about the candidate's own GitHub repository.

import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Quote } from "lucide-react";
import api, { postOnce } from "../lib/api";
import { readSetting, writeSetting } from "../lib/storage";
import { loadPreferences } from "../lib/preferences";
import { AppHeader, Frame, PageIntro } from "../components/app/AppChrome";
import { LoadError } from "../components/app/LoadState";
import { COMPANIES } from "../constants/companies";
import { humanize } from "./knowledge/graph";
import { EMPTY_REPO, RepoBrief, RepoField } from "./interview/OwnCode";

// Ordered by seniority (the rating band each is scored against). The ids
// are the role names the backend stores and bands are keyed by; the two
// without a level in their name say where they sit.
const ROLES = [
  "Software Engineer — L3",
  "Senior Engineer — L4", "Backend Engineer — L4", "Frontend Engineer — L4",
  "ML Engineer", "Staff Engineer — L5", "Systems Architect",
];
const LEVEL_NOTE = { "ML Engineer": "between L4 and L5", "Systems Architect": "staff level and above" };

const PERSONAS = [
  { id: "standard", label: "Standard", blurb: "Neutral and evaluative, closest to a real interview loop." },
  { id: "hostile", label: "Hostile", blurb: "Pushes back on every assumption to test how you hold up under pressure." },
  { id: "socratic", label: "Socratic", blurb: "Answers with questions that lead you toward the approach." },
  { id: "exhausted", label: "Exhausted", blurb: "Low energy, wants it short. Tests whether you can carry the room." },
];

const KNOWN = new Set(COMPANIES.map((c) => c.id));
const OTHER = "__other__";
const titleCase = (s = "") => s.replace(/\b\w/g, (c) => c.toUpperCase());

function Fieldset({ legend, hint, children }) {
  return (
    <fieldset className="mb-12 last:mb-0">
      <legend className="float-left mb-1 w-full font-headline text-[26px] font-bold tracking-[-0.025em] text-white">{legend}</legend>
      {hint && <p className="clear-both mb-4 max-w-[60ch] text-[16px] text-[#cdc9ec]">{hint}</p>}
      <div className="clear-both pt-3">{children}</div>
    </fieldset>
  );
}

// A native radio, visually a selectable row: keyboard arrows, focus and
// screen-reader semantics come for free.
function Choice({ name, value, checked, onChange, children, className = "" }) {
  return (
    <label className={`group relative flex cursor-pointer items-start gap-3 rounded-xl px-4 py-4 transition-colors duration-200 ${
      checked
        ? "bg-[#f4f5fb] text-[#1b1938]"
        : "bg-white/10 text-white hover:bg-white/[0.17]"} ${className}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)}
        className="peer sr-only" />
      <span aria-hidden="true" className={`mt-[3px] grid h-[17px] w-[17px] shrink-0 place-items-center rounded-full border ${checked ? "border-[#5a3fd6]" : "border-white/50"}`}>
        {checked && <span className="h-[9px] w-[9px] rounded-full bg-[#5a3fd6]" />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 hidden rounded-xl outline outline-2 outline-offset-2 outline-[#ffe14d] peer-focus-visible:block" />
    </label>
  );
}

function bandNote(band, elo) {
  if (!band) return null;
  if (elo < band.low) return `${band.low - elo} below this band`;
  if (elo > band.high) return `${elo - band.high} above this band`;
  return "You're in this band";
}

function Brief({ name, role, persona, profile, loading, error, onRetry, record, gap, preview, previewState, onPreview, repo }) {
  return (
    <div className="sheet">
    <div className="sheet-face px-6 py-7 sm:px-8 sm:py-9">
      <h2 className="font-headline text-[44px] font-extrabold leading-[0.95] tracking-[-0.04em]">{name || "Your company"}</h2>
      <p className="mt-3 text-[17px] font-medium">{role}</p>
      <p className="text-[17px] text-[#55537a]">{persona} interviewer</p>

      {loading ? (
        <div aria-busy="true" aria-label="Loading the company profile" className="mt-5 space-y-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-[#1b1938]/[0.07]" />)}
        </div>
      ) : error ? (
        <LoadError tone="paper" className="mt-6" title="This company's profile didn't load" message={error} onRetry={onRetry} />
      ) : profile && (
        <dl className="mt-7 grid gap-5 text-[16px] leading-snug sm:grid-cols-2">
          {profile.typical_rounds && (
            <div className="sm:col-span-2"><dt className="text-[15px] text-[#55537a]">Typical loop</dt><dd className="mt-0.5">{profile.typical_rounds}</dd></div>
          )}
          {profile.question_style && (
            <div className="sm:col-span-2"><dt className="text-[15px] text-[#55537a]">How they ask</dt><dd className="mt-0.5">{profile.question_style}</dd></div>
          )}
          {profile.green_flags?.length > 0 && (
            <div>
              <dt className="text-[15px] font-semibold text-[#0a7547]">They reward</dt>
              <dd><ul className="mt-1 space-y-1">{profile.green_flags.map((f) => <li key={f}>{f}</li>)}</ul></dd>
            </div>
          )}
          {profile.red_flags?.length > 0 && (
            <div>
              <dt className="text-[15px] font-semibold text-[#8a3a12]">They push back on</dt>
              <dd><ul className="mt-1 space-y-1">{profile.red_flags.map((f) => <li key={f}>{f}</li>)}</ul></dd>
            </div>
          )}
          {typeof profile.difficulty_bias === "number" && profile.difficulty_bias !== 1 && (
            <div className="sm:col-span-2">
              <dt className="text-[15px] text-[#55537a]">Difficulty</dt>
              <dd className="mt-0.5">
                We rate this loop {profile.difficulty_bias > 1 ? "harder" : "easier"} than average. Your own rating sets how hard the questions are.
              </dd>
            </div>
          )}
        </dl>
      )}

      {profile && !loading && <p className="mt-5 text-[15px] text-[#55537a]">This is our own profile, not information from the company.</p>}

      {repo && <RepoBrief data={repo} />}

      {(record.length > 0 || gap) && (
        <div className="mt-7 border-t border-[#1b1938]/15 pt-5 text-[16px] leading-relaxed">
          {record.length > 0 && (
            <p>
              Your last {record.length === 1 ? "interview" : `${record.length} interviews`} here scored{" "}
              {record.map((s, i) => (
                <span key={s.id}>
                  <span className="font-semibold tabular-nums">{s.score != null ? s.score.toFixed(1) : "–"}</span>
                  {i < record.length - 2 ? ", " : i === record.length - 2 ? " and " : ""}
                </span>
              ))}.
            </p>
          )}
          {gap && <p className="mt-1">Your most urgent gap for them is <span className="bg-[#ffe14d] px-1 font-semibold">{humanize(gap)}</span>.</p>}
        </div>
      )}

      <div className="mt-7 border-t border-[#1b1938]/15 pt-5">
        {preview ? (
          <figure>
            <figcaption className="text-[15px] text-[#55537a]">The interview will open with</figcaption>
            <blockquote className="mt-2 flex gap-2.5 text-[19px] leading-relaxed [font-family:var(--script)]">
              <Quote size={14} aria-hidden="true" className="mt-1 shrink-0 text-[#5a3fd6]" />
              {preview.question}
            </blockquote>
          </figure>
        ) : (
          <>
            <button type="button" onClick={onPreview} disabled={previewState === "loading"}
              className="rounded-full bg-[#1b1938] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#3a3570] disabled:opacity-50">
              {previewState === "loading" ? "Writing the question…" : "Preview the first question"}
            </button>
            <p className="mt-2 text-[15px] text-[#55537a]">
              {previewState === "error" ? "Couldn't write a preview. Starting still works." : "Optional. If you start afterwards, the interview opens with the same question."}
            </p>
          </>
        )}
      </div>
    </div>
    </div>
  );
}

export default function InterviewSetup({ onStart, user, onGoBack }) {
  const [companyChoice, setCompanyChoice] = useState(() => {
    const saved = readSetting("ic_last_company", "google");
    return KNOWN.has(saved) ? saved : OTHER;
  });
  const [customCompany, setCustomCompany] = useState(() => {
    const saved = readSetting("ic_last_company", "");
    return KNOWN.has(saved) ? "" : saved;
  });
  const [role, setRole] = useState(() => {
    const saved = readSetting("ic_last_role");
    return ROLES.includes(saved) ? saved : ROLES[1];
  });
  const [persona, setPersona] = useState(() => {
    const saved = readSetting("ic_last_persona");
    return PERSONAS.some((p) => p.id === saved) ? saved : "standard";
  });

  const company = companyChoice === OTHER ? customCompany.trim().toLowerCase() : companyChoice;
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [profile, setProfile] = useState({ data: null, loading: true, error: "" });
  const [bands, setBands] = useState({});
  const [record, setRecord] = useState([]);
  const [gap, setGap] = useState(null);
  const [preview, setPreview] = useState({ data: null, state: "idle" });
  const [about, setAbout] = useState("usual"); // or "own-code"
  const [repo, setRepo] = useState(EMPTY_REPO);
  const repoRef = useRef(null);
  const repoAsked = useRef(""); // the address the latest look was for
  const [launch, setLaunch] = useState({ state: "idle", error: "" });
  const customRef = useRef(null);
  const elo = Math.round(user?.elo_rating ?? 1200);

  useEffect(() => {
    if (company) writeSetting("ic_last_company", company);
    writeSetting("ic_last_role", role);
    writeSetting("ic_last_persona", persona);
  }, [company, role, persona]);

  // The interview room needs the live-coaching setting on its first frame.
  useEffect(() => { loadPreferences(); }, []);
  useEffect(() => { api.get("/roles/elo-bands").then((r) => setBands(r.data || {})).catch(() => setBands({})); }, []);

  // Profile: immediate for known companies; debounced while typing another.
  useEffect(() => {
    if (!company || company.length < 2) {
      setProfile({ data: null, loading: false, error: "" });
      return undefined;
    }
    let cancelled = false;
    setProfile((p) => ({ ...p, loading: true, error: "" }));
    const timer = setTimeout(() => {
      api.get(`/companies/${encodeURIComponent(company)}/profile`)
        .then((r) => !cancelled && setProfile({ data: r.data, loading: false, error: "" }))
        .catch((err) => !cancelled && setProfile({ data: null, loading: false, error: err.message }));
    }, KNOWN.has(company) ? 0 : 700);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [company, profileAttempt]);

  useEffect(() => {
    if (!company) return undefined;
    let cancelled = false;
    Promise.all([api.get("/user/sessions"), api.get("/user/gap-queue", { params: { company } })])
      .then(([s, g]) => {
        if (cancelled) return;
        setRecord((s.data?.sessions || []).filter((x) => (x.company_target || "").toLowerCase() === company).slice(0, 3));
        setGap(g.data?.queue?.[0]?.gap || null);
      })
      .catch(() => { if (!cancelled) { setRecord([]); setGap(null); } });
    return () => { cancelled = true; };
  }, [company]);

  // A preview belongs to exactly one combination of choices.
  const ownCode = about === "own-code" ? repo.address.trim() : null;
  useEffect(() => { setPreview({ data: null, state: "idle" }); }, [company, role, persona, ownCode]);

  const displayName = useMemo(() => {
    if (!company) return "";
    return COMPANIES.find((c) => c.id === company)?.name || profile.data?.name || titleCase(company);
  }, [company, profile.data]);
  const personaLabel = PERSONAS.find((p) => p.id === persona)?.label;
  const ready = company.length >= 2 && ownCode !== "";

  async function lookAtRepo() {
    const address = repo.address.trim();
    if (!address) return;
    repoAsked.current = address;
    setRepo((r) => ({ ...r, state: "loading", data: null, error: "" }));
    let result;
    try {
      result = { state: "done", data: (await api.post("/repo/look", { repo: address })).data };
    } catch (err) {
      result = { state: "error", error: err.message };
    }
    // The address may have been changed while this one was being read.
    if (repoAsked.current === address) setRepo((r) => ({ ...r, ...result }));
  }

  function changeAddress(address) {
    repoAsked.current = "";
    setRepo({ ...EMPTY_REPO, address });
  }

  async function loadPreview() {
    setPreview({ data: null, state: "loading" });
    try {
      const res = await postOnce("/session/preview", { user_name: user?.name || "Candidate", company, role, elo, persona, repo: ownCode });
      setPreview({ data: res.data, state: "done" });
    } catch {
      setPreview({ data: null, state: "error" });
    }
  }

  async function start() {
    if (!ready || launch.state === "starting") return;
    setLaunch({ state: "starting", error: "" });
    try {
      const res = await postOnce("/session/start", {
        user_name: user?.name || "Candidate", company, role, elo, persona, preview_id: preview.data?.preview_id || null, repo: ownCode,
      });
      onStart?.({ ...res.data, company, role, persona, elo });
    } catch (err) {
      setLaunch({ state: "idle", error: err.message || "Couldn't start the interview. Try again." });
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-transparent font-sans text-slate-200 selection:bg-indigo-500/40">
      <AppHeader back={{ label: "Overview", onClick: onGoBack }} />

      <PageIntro
        title="Set up an interview"
        subtitle="Pick the company, the level and who's across the table. Your rating sets the difficulty; each answer is scored as you go."
      />

      <Frame className="flex-1">
        <div className="grid gap-x-14 gap-y-14 px-5 pb-20 pt-2 md:px-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <form onSubmit={(e) => { e.preventDefault(); start(); }} className="min-w-0">
            <Fieldset legend="Company" hint="Known companies use a built-in profile; any other name gets one written for it.">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {COMPANIES.map((c) => (
                  <Choice key={c.id} name="company" value={c.id} checked={companyChoice === c.id} onChange={setCompanyChoice}>
                    <span className="flex items-center gap-2 text-[17px] font-semibold">
                      <span className="grid h-4 w-4 place-items-center">{c.logo}</span>{c.name}
                    </span>
                  </Choice>
                ))}
                <Choice name="company" value={OTHER} checked={companyChoice === OTHER}
                  onChange={(v) => { setCompanyChoice(v); requestAnimationFrame(() => customRef.current?.focus()); }}>
                  <span className="text-[17px] font-semibold">Another</span>
                </Choice>
              </div>
              {companyChoice === OTHER && (
                <label className="mt-3 block">
                  <span className="text-[15px] text-[#cdc9ec]">Company name</span>
                  <input ref={customRef} value={customCompany} onChange={(e) => setCustomCompany(e.target.value)} maxLength={50}
                    placeholder="e.g. Stripe" autoComplete="off"
                    className="mt-1 w-full rounded-lg border border-white/30 bg-[#120d31] px-4 py-3 text-[17px] text-white placeholder:text-[#a49fd0] sm:w-80" />
                </label>
              )}
            </Fieldset>

            <Fieldset legend="Role and level" hint={`Your rating is ${elo.toLocaleString("en-US")}. Each role has a rating band to aim for; pick the one you're interviewing for.`}>
              <div className="grid gap-2 sm:grid-cols-2">
                {ROLES.map((r) => {
                  const band = bands[r];
                  return (
                    <Choice key={r} name="role" value={r} checked={role === r} onChange={setRole}>
                      <span className="block text-[17px] font-semibold">{r}</span>
                      {band && (
                        <span className="mt-0.5 block text-[15px] opacity-80">
                          <span className="tabular-nums">{band.low.toLocaleString("en-US")}–{band.high.toLocaleString("en-US")}</span>
                          {LEVEL_NOTE[r] && <>, {LEVEL_NOTE[r]}</>}. {bandNote(band, elo)}
                        </span>
                      )}
                    </Choice>
                  );
                })}
              </div>
            </Fieldset>

            <Fieldset legend="Interviewer">
              <div className="grid gap-2 sm:grid-cols-2">
                {PERSONAS.map((p) => (
                  <Choice key={p.id} name="persona" value={p.id} checked={persona === p.id} onChange={setPersona}>
                    <span className="block text-[17px] font-semibold">{p.label}</span>
                    <span className="mt-0.5 block text-[15px] leading-snug opacity-80">{p.blurb}</span>
                  </Choice>
                ))}
              </div>
            </Fieldset>
            <Fieldset legend="Questions about">
              <div className="grid gap-2 sm:grid-cols-2">
                <Choice name="about" value="usual" checked={about === "usual"} onChange={setAbout}>
                  <span className="block text-[17px] font-semibold">The usual topics</span>
                  <span className="mt-0.5 block text-[15px] leading-snug opacity-80">System design, algorithms, teamwork, in this company's style.</span>
                </Choice>
                <Choice name="about" value="own-code" checked={about === "own-code"}
                  onChange={(v) => { setAbout(v); requestAnimationFrame(() => repoRef.current?.focus()); }}>
                  <span className="block text-[17px] font-semibold">My own code</span>
                  <span className="mt-0.5 block text-[15px] leading-snug opacity-80">Defend real lines from one of your GitHub projects.</span>
                </Choice>
              </div>
              {about === "own-code" && <RepoField repo={repo} onAddress={changeAddress} onLook={lookAtRepo} inputRef={repoRef} />}
            </Fieldset>
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>

          <aside aria-label="Company brief" className="on-desk lg:sticky lg:top-24 lg:self-start">
            <Brief name={displayName} role={role} persona={personaLabel} profile={profile.data} loading={profile.loading} error={profile.error} onRetry={() => setProfileAttempt((n) => n + 1)}
              record={record} gap={gap} preview={preview.data} previewState={preview.state}
              repo={about === "own-code" ? repo.data : null}
              onPreview={ready ? loadPreview : undefined} />
          </aside>
        </div>
      </Frame>

      <div className="sticky bottom-0 z-30 border-t border-white/10 bg-[#17103d]">
        <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between md:px-8">
          <div className="min-w-0 text-[17px]" aria-live="polite">
            {launch.error ? (
              <p role="alert" className="text-[#ffb3a1]">{launch.error}</p>
            ) : launch.state === "starting" ? (
              <p className="text-[#e3dffb]">Writing your first question. This takes a few seconds.</p>
            ) : (
              <p className="truncate font-medium text-white">
                {ready ? <>{displayName}, {role}, {personaLabel?.toLowerCase()} interviewer</> : company.length < 2 ? "Enter a company name to continue." : "Paste your repository's address to continue."}
              </p>
            )}
          </div>
          <button type="button" onClick={start} disabled={!ready || launch.state === "starting"}
            className="btn-liquid flex shrink-0 items-center justify-center gap-2 rounded-full px-8 py-4 text-[16px] font-semibold disabled:cursor-not-allowed disabled:opacity-50">
            <Play size={14} aria-hidden="true" />
            {launch.state === "starting" ? "Starting…" : "Start interview"}
          </button>
        </div>
      </div>
    </div>
  );
}
