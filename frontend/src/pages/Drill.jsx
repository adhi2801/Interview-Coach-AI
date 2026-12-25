// A five-minute drill on one topic: a small question, an answer from memory,
// then which points it made, in the person's own words, and a strong answer.
// Practice: nothing here moves the rating.

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { AppHeader, Frame, PageIntro } from "../components/app/AppChrome";
import { postOnce } from "../lib/api";
import { useTransitionNavigate } from "../lib/navigation";
import { MOD_KEY } from "../lib/utils";
import Checks from "./interview/Checks";
import { humanize } from "./knowledge/graph";

const MIN_WORDS = 5;
const draftKey = (id) => `ic_drill:${id}`;
const kept = (id) => { try { return sessionStorage.getItem(draftKey(id)) || ""; } catch { return ""; } };
function keep(id, text) {
  try {
    if (text) sessionStorage.setItem(draftKey(id), text);
    else sessionStorage.removeItem(draftKey(id));
  } catch { /* the page still has it */ }
}

function lastTime(before) {
  const last = before?.at(-1);
  if (!last) return "Your first drill on this topic.";
  const days = Math.floor((Date.now() - Date.parse(`${last.at.replace(/Z$/, "")}Z`)) / 86_400_000);
  const when = days < 1 ? "in the last day" : days === 1 ? "yesterday" : `${days} days ago`;
  return `Last drill, ${when}: ${last.met} of ${last.of} points.`;
}

function Problem({ title, message, action, onAction }) {
  return (
    <div role="alert" className="max-w-[60ch]">
      <h2 className="font-headline text-[26px] font-bold text-white">{title}</h2>
      <p className="mt-2 text-[17px] text-[#e3dffb]">{message}</p>
      <button type="button" onClick={onAction} className="mt-5 min-h-11 rounded-full border border-white/30 px-6 text-[16px] font-medium text-white hover:bg-white/10">{action}</button>
    </div>
  );
}

export default function Drill() {
  const topic = decodeURIComponent(useParams().topic);
  const [params] = useSearchParams();
  const ownTab = params.get("from") === "interview";
  const navigate = useTransitionNavigate();
  const [drill, setDrill] = useState(null);
  const [answer, setAnswer] = useState("");
  const [state, setState] = useState("loading"); // loading | answering | checking | done
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const box = useRef(null);
  const outcome = useRef(null);
  const wanted = useRef(null); // the request whose reply still matters

  const begin = useCallback(async () => {
    const mine = Symbol(topic);
    wanted.current = mine;
    setState("loading"); setError(""); setResult(null); setDrill(null);
    try {
      const { data } = await postOnce("/drills", { topic }, { timeout: 60_000 });
      if (wanted.current !== mine) return;
      setDrill(data);
      setAnswer(kept(data.id));
      setState("answering");
    } catch (err) {
      if (wanted.current === mine) setError(err.message || "Please try again.");
    }
  }, [topic]);

  useEffect(() => {
    begin();
    return () => { wanted.current = null; };
  }, [begin]);
  useEffect(() => { if (drill) box.current?.focus({ preventScroll: true }); }, [drill]);
  useEffect(() => { if (result) outcome.current?.focus(); }, [result]);

  const words = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  const ready = words >= MIN_WORDS && state === "answering";

  async function check() {
    if (!ready) return;
    const mine = wanted.current;
    setState("checking"); setError("");
    try {
      const { data } = await postOnce(`/drills/${drill.id}/answer`, { answer: answer.trim() }, { timeout: 60_000 });
      if (wanted.current !== mine) return;
      keep(drill.id, "");
      setResult(data);
      setState("done");
    } catch (err) {
      if (wanted.current !== mine) return;
      setError(err.message || "Please try again.");
      setState("answering");
    }
  }

  const name = humanize(topic);
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-transparent font-sans text-white selection:bg-indigo-500/40">
      <AppHeader back={ownTab ? undefined : { label: "Back", onClick: () => navigate(-1) }} />
      <PageIntro title={name} subtitle={ownTab
        ? "About five minutes, from memory. Your interview is still open in the other tab."
        : "About five minutes, from memory. Practice only: your rating doesn't change."} />
      <Frame className="flex-1" innerClassName="px-5 pb-24 md:px-8">
        {!drill && error ? (
          <Problem title="The drill didn't load" message={error} action="Try again" onAction={begin} />
        ) : !drill ? (
          <div aria-busy="true" className="max-w-[52rem]">
            <p role="status" className="text-[17px] text-[#e3dffb]">Writing a question on {name.toLowerCase()}…</p>
            <div className="mt-5 h-72 animate-pulse rounded-2xl bg-white/[0.06]" />
          </div>
        ) : (
          <div className="max-w-[58rem]">
            <div className="min-w-0">
              <section aria-label="The question" className="on-desk sheet">
                <div className="sheet-face px-5 py-7 md:px-9 md:py-9">
                  <p className="mb-5 text-[15px] text-[#55537a]">{lastTime(drill.before)}</p>
                  <p className="max-w-[62ch] text-[18px] leading-relaxed text-[#1b1938]">{drill.situation}</p>
                  <h2 className="mt-4 max-w-[34ch] text-pretty font-headline text-[26px] font-bold leading-[1.15] tracking-[-0.02em] text-[#1b1938] md:text-[32px]">{drill.ask}</h2>
                  <textarea ref={box} value={answer} readOnly={state !== "answering"} maxLength={3000} aria-label="Your answer"
                    onChange={(e) => { setAnswer(e.target.value); keep(drill.id, e.target.value); }}
                    onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); check(); } }}
                    placeholder="Three to six sentences, without looking it up."
                    className={`answer-text -mx-3 mt-6 block w-[calc(100%+1.5rem)] resize-y rounded-lg border border-[#1b1938]/20 bg-white/60 px-3 py-3 outline-none placeholder:text-[#6b6990] ${state === "done" ? "min-h-[110px]" : "min-h-[180px]"}`} />
                </div>
              </section>

              {state !== "done" && (
                <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
                  <button type="button" onClick={check} disabled={!ready} className="btn-liquid min-h-12 rounded-full px-7 text-[16px] font-semibold disabled:opacity-60">
                    {state === "checking" ? "Checking your answer…" : "Check my answer"}
                  </button>
                  <span className="text-[15px] text-[#cdc9ec]">{state === "answering" && (words < MIN_WORDS ? "Even a rough attempt helps you remember it." : `${MOD_KEY}+Enter works too.`)}</span>
                </div>
              )}
              {error && <p role="alert" className="mt-4 max-w-[60ch] text-[16px] text-[#ffb3a3]">{error} Your answer is still here.</p>}

              {result && (
                <div ref={outcome} tabIndex={-1} className="mt-12 outline-none">
                  <Checks checks={result.checks} />
                  {result.wrong && <p className="mt-6 max-w-[62ch] text-[17px] leading-relaxed text-white"><span className="font-semibold text-[#ffb3a3]">Check this: </span>{result.wrong}</p>}
                  <section aria-labelledby="strong" className="on-desk index-card mt-10 max-w-[46rem] px-6 pb-6 pt-4">
                    <h3 id="strong" className="font-headline text-[20px] font-bold">One strong answer</h3>
                    <p className="mt-4 text-[17px] leading-relaxed">{result.strong_answer}</p>
                    <p className="mt-3 text-[15px] text-[color:var(--ink-soft)]">Written by the AI. Other approaches count too.</p>
                  </section>
                  <div className="mt-9 flex flex-wrap gap-3">
                    <button type="button" onClick={begin} className="btn-liquid min-h-12 rounded-full px-7 text-[16px] font-semibold">Another on {name.toLowerCase()}</button>
                    {!ownTab && <button type="button" onClick={() => navigate(`/study-plan?topic=${encodeURIComponent(topic)}`)} className="min-h-12 rounded-full border border-white/30 px-6 text-[16px] font-medium text-white hover:bg-white/10">See what it builds on</button>}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Frame>
    </div>
  );
}
