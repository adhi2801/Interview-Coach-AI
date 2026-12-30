// The aptitude test: choose, answer, see what it shows. The server keeps the
// key and the clock, and the address holds the test, so a refresh carries on.

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { AppHeader, Frame, PageIntro } from "../components/app/AppChrome";
import api, { postOnce } from "../lib/api";
import { useTransitionNavigate } from "../lib/navigation";
import { Question, Worked } from "./aptitude/Question";
import Result from "./aptitude/Result";
import Start from "./aptitude/Start";
import "../styles/desk.css";

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Whole seconds left, counted from a fixed end so a sleeping tab can't drift. */
function useSecondsLeft(seconds, onOver) {
  const [left, setLeft] = useState(seconds);
  const over = useRef(onOver);
  useEffect(() => { over.current = onOver; });
  useEffect(() => {
    if (seconds == null) return undefined;
    const end = Date.now() + seconds * 1000;
    const tick = () => {
      const now = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(now);
      if (now === 0) { clearInterval(timer); over.current(); }
    };
    const timer = setInterval(tick, 500);
    tick();
    return () => clearInterval(timer);
  }, [seconds]);
  return left;
}

function Clock({ seconds, onOver }) {
  const left = useSecondsLeft(seconds, onOver);
  return (
    <p className="text-[17px] text-[#e3dffb]">
      <span className="font-headline text-[26px] font-bold tabular-nums text-white">{clock(left)}</span> left
      <span role="status" className="sr-only">{left === 60 ? "One minute left" : ""}</span>
    </p>
  );
}

function Running({ state, onState }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [held, setHeld] = useState(null); // practice: the next state, behind the worked answer

  async function send(path, body) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const { data } = await postOnce(`/aptitude/${state.id}/${path}`, body, { timeout: 20_000 });
      if (data.last) setHeld(data);
      else onState(data);
    } catch (err) {
      setError(err.message || "Please try again.");
    }
    setBusy(false);
  }
  const finish = () => send("finish", {});

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <p className="text-[17px] text-[#e3dffb]"><span className="font-headline text-[26px] font-bold tabular-nums text-white">Question {held ? held.number - (held.finished ? 0 : 1) : state.number}</span> of {state.length}<span className="hidden sm:inline">. {state.mode === "practice" ? "No clock, and the working comes after each answer." : "The answers come at the end."}</span></p>
        {state.seconds_left != null && <Clock seconds={state.seconds_left} onOver={finish} />}
      </div>
      {held
        ? <Worked asked={held.last} last={held.finished} onNext={() => { onState(held); setHeld(null); }} />
        : <Question key={state.number} question={state.question} busy={busy} onAnswer={(choice, sure) => send("answer", { number: state.number, choice, sure })} />}
      {error && <p role="alert" className="mt-4 text-[16px] text-rose-200">That didn&apos;t go through. {error} Your choice is still here.</p>}
      {!held && (
        <button type="button" onClick={finish} disabled={busy} className="mt-6 min-h-11 text-[16px] text-[#e3dffb] underline underline-offset-4 hover:text-white">
          Finish now and see the result
        </button>
      )}
    </div>
  );
}

export default function Aptitude() {
  const { id } = useParams();
  const navigate = useTransitionNavigate();
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const here = state && String(state.id) === id ? state : null;

  const load = useCallback(async () => {
    setError("");
    try {
      setState((await api.get(`/aptitude/${id}`)).data);
    } catch (err) {
      setError(err.message || "Please try again.");
    }
  }, [id]);
  useEffect(() => { if (id && !here) load(); }, [id, here, load]);

  function begun(data) {
    setState(data);
    navigate(`/aptitude/${data.id}`);
  }

  const running = !!here && !here.finished;
  const [title, subtitle] = !id ? ["Aptitude test", "Many companies send one before any interview. Questions get harder as you get them right."]
    : here?.finished ? ["Your result", null]
      : here?.mode === "practice" ? ["Practice", "No clock. The working is shown after every answer."] : ["Aptitude test", "Answers are shown at the end."];
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-transparent font-sans text-white selection:bg-indigo-500/40">
      <AppHeader back={{ label: id ? "All tests" : "Back", onClick: () => navigate(id ? "/aptitude" : "/") }} />
      {running ? <h1 className="sr-only">{title}</h1> : <PageIntro title={title} subtitle={subtitle} />}
      <Frame className="flex-1" innerClassName={`px-5 pb-24 md:px-8 ${running ? "pt-6" : ""}`}>
        {!id ? <Start onBegun={begun} />
          : here ? (here.finished ? <Result state={here} onBegun={begun} /> : <Running state={here} onState={setState} />)
            : error ? (
              <div role="alert">
                <p className="text-[17px] text-[#e3dffb]">This test didn&apos;t load. {error}</p>
                <button type="button" onClick={load} className="mt-4 min-h-11 rounded-full border border-white/30 px-6 text-[16px] font-medium hover:bg-white/10">Try again</button>
              </div>
            ) : <div role="status" aria-label="Loading the test" className="h-80 max-w-[58rem] animate-pulse rounded-2xl bg-white/[0.06]" />}
      </Frame>
    </div>
  );
}
