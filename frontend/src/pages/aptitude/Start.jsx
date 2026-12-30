// Choosing a test, and the ones before.
import { useEffect, useState } from "react";
import api, { postOnce } from "../../lib/api";
import { useTransitionNavigate } from "../../lib/navigation";

const SECTIONS = [
  ["numerical", "Numerical", "Percentages, ratios, speed, work, interest, chance, tables"],
  ["logical", "Logical", "Series, statements, seating, codes, directions, family"],
  ["pseudocode", "Pseudocode", "Loops, recursion and lists, read by hand"],
];
const MINUTES = { 10: "12 and a half minutes", 20: "25 minutes" };

export default function Start({ onBegun }) {
  const navigate = useTransitionNavigate();
  const [sections, setSections] = useState(SECTIONS.map(([id]) => id));
  const [length, setLength] = useState(10);
  const [starting, setStarting] = useState("");
  const [error, setError] = useState("");
  const [tests, setTests] = useState(null);
  useEffect(() => {
    let alive = true;
    api.get("/aptitude").then(({ data }) => alive && setTests(data.tests)).catch(() => alive && setTests([]));
    return () => { alive = false; };
  }, []);
  const open = tests?.find((t) => !t.finished);

  async function start(mode) {
    setStarting(mode); setError("");
    try {
      onBegun((await postOnce("/aptitude", { mode, sections, length }, { timeout: 20_000 })).data);
    } catch (err) {
      setError(err.message || "Please try again.");
      setStarting("");
    }
  }
  const toggle = (id) => setSections((now) => (now.includes(id) ? now.filter((s) => s !== id) : [...now, id]));

  return (
    <div className="grid max-w-[72rem] gap-12 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <section className="on-desk sheet"><div className="sheet-face p-6 sm:p-9">
        <fieldset>
          <legend className="font-headline text-[24px] font-bold tracking-[-0.02em]">What to cover</legend>
          <div className="mt-3 grid gap-2">
            {SECTIONS.map(([id, name, what]) => (
              <label key={id} className="apt-option">
                <input type="checkbox" checked={sections.includes(id)} onChange={() => toggle(id)} />
                <span><span className="font-semibold">{name}</span><span className="block text-[16px] text-[#55537a] sm:ml-3 sm:inline">{what}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
          <legend className="float-left mr-6 font-headline text-[20px] font-bold leading-[3.5rem]">How many questions</legend>
          <div className="grid w-48 grid-cols-2 gap-2">
            {[10, 20].map((n) => (
              <label key={n} className="apt-option"><input type="radio" name="length" checked={length === n} onChange={() => setLength(n)} /><span className="font-semibold">{n}</span></label>
            ))}
          </div>
        </fieldset>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" disabled={!sections.length || !!starting} onClick={() => start("test")}
            className="min-h-12 rounded-full bg-[#1b1938] px-7 text-[17px] font-semibold text-white hover:bg-[#2f2b5c] disabled:opacity-45">{starting === "test" ? "Starting…" : "Start the timed test"}</button>
          <button type="button" disabled={!sections.length || !!starting} onClick={() => start("practice")}
            className="min-h-12 rounded-full border-2 border-[#1b1938] px-7 text-[17px] font-semibold hover:bg-[#1b1938]/[0.07] disabled:opacity-45">{starting === "practice" ? "Starting…" : "Practise without a clock"}</button>
        </div>
        <p className="mt-4 text-[16px] text-[#55537a]">{sections.length ? `The timed test takes ${MINUTES[length]}. Your interview rating doesn't change.` : "Choose at least one."}</p>
        {error && <p role="alert" className="mt-4 text-[16px] text-[#b3152f]">It didn&apos;t start. {error}</p>}
      </div></section>

      <section aria-labelledby="apt-before">
        <h2 id="apt-before" className="font-headline text-[24px] font-bold">Your tests</h2>
        {open && (
          <button type="button" onClick={() => navigate(`/aptitude/${open.id}`)} className="mt-4 w-full rounded-lg bg-[#ffe14d] px-5 py-4 text-left text-[17px] font-semibold text-[#1b1938] hover:bg-[#ffd91f]">
            Carry on with your {open.mode === "test" ? "timed test" : "practice"}
            <span className="block font-normal">{open.answered} of {open.length} answered{open.mode === "test" ? ". The clock is still running." : ""}</span>
          </button>
        )}
        {tests === null ? <p role="status" className="mt-4 text-[17px] text-[#e3dffb]">Loading…</p>
          : tests.length === 0 ? <p className="mt-4 max-w-[44ch] text-[17px] text-[#e3dffb]">None yet. A result shows which mistakes you make and how often you&apos;re right when you feel sure.</p>
            : <ul className="mt-3">{tests.filter((t) => t.finished).map((t) => (
              <li key={t.id} className="border-t border-white/15 first:border-0">
                <button type="button" onClick={() => navigate(`/aptitude/${t.id}`)} className="flex min-h-14 w-full items-baseline justify-between gap-4 py-3 text-left text-[17px] hover:text-white">
                  <span>{t.mode === "test" ? "Timed test" : "Practice"}<span className="block text-[15px] text-[#cdc9ec]">{new Date(`${t.at}Z`).toLocaleDateString([], { day: "numeric", month: "long" })}</span></span>
                  <span className="font-headline text-[21px] font-bold tabular-nums">{t.right} of {t.answered}</span>
                </button>
              </li>
            ))}</ul>}
      </section>
    </div>
  );
}
