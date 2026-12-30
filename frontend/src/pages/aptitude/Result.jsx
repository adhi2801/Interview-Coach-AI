// What the answers show: the count, the mistakes by name, sure against right,
// and one thing to do next. No percentile: there is no group to compare with.
import { useState } from "react";
import { postOnce } from "../../lib/api";
import { Explained, Material } from "./Question";

const NAMES = { numerical: "Numerical", logical: "Logical", pseudocode: "Pseudocode" };

/** What being sure was worth. Says nothing on fewer than three answers. */
export function sureness({ sure, unsure }) {
  if (sure.of < 3) return null;
  const missed = sure.of - sure.right;
  if (missed === 0) return `You were right all ${sure.of} times you felt sure.`;
  const guessed = unsure.right ? ` You also got ${unsure.right} of the ${unsure.of} you weren't sure of.` : "";
  return `You felt sure ${sure.of} times and were wrong ${missed} of them. Those are worth checking twice.${guessed}`;
}

export const weakest = (sections) => [...sections].sort((a, b) => a.right / a.of - b.right / b.of || a.level - b.level)[0];

export default function Result({ state, onBegun }) {
  const { result, review } = state;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [onlyMissed, setOnlyMissed] = useState(true);
  const next = result.of && result.right < result.of ? weakest(result.sections) : null;
  const shown = review.map((r, i) => ({ ...r, n: i + 1 })).filter((r) => !onlyMissed || !r.right);
  const said = sureness(result);

  async function practise() {
    setBusy(true); setError("");
    try {
      onBegun((await postOnce("/aptitude", { mode: "practice", sections: next ? [next.section] : state.sections, length: 10 }, { timeout: 20_000 })).data);
    } catch (err) {
      setError(err.message || "Please try again."); setBusy(false);
    }
  }

  if (!result.of) return <p className="max-w-[50ch] text-[18px] text-[#e3dffb]">Nothing was answered, so there&apos;s nothing to show. Start another when you&apos;re ready.</p>;
  return (
    <div className="max-w-[72rem]">
      <section className="on-desk sheet"><div className="sheet-face grid gap-x-14 gap-y-9 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div>
          <p className="font-headline text-[clamp(64px,11vw,120px)] font-extrabold leading-[0.85] tracking-[-0.05em] tabular-nums">{result.right}<span className="text-[0.36em] tracking-[-0.02em] text-[#55537a]"> of {result.of}</span></p>
          <p className="mt-5 text-[17px] text-[#55537a]">About {result.seconds_each} seconds a question{result.skipped ? `, ${result.skipped} skipped` : ""}.</p>
          <ul className="mt-7 space-y-4">
            {result.sections.map((s) => (
              <li key={s.section}>
                <div className="flex justify-between text-[17px]"><span className="font-medium">{NAMES[s.section]}</span><span className="tabular-nums">{s.right} of {s.of}</span></div>
                <div aria-hidden="true" className="mt-1.5 h-2.5 bg-[#1b1938]/12"><div className="h-full bg-[#1b1938]" style={{ width: `${(100 * s.right) / s.of}%` }} /></div>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="font-headline text-[26px] font-bold tracking-[-0.025em]">{result.mistakes.length ? "What went wrong" : "No repeated mistake"}</h2>
          {result.mistakes.length > 0 ? (
            <ul className="mt-3 space-y-2.5 text-[18px] leading-[1.5]">
              {result.mistakes.map((m) => <li key={m.id}><mark className="apt-mark">{m.text}</mark>{m.times > 1 && <span className="text-[#55537a]"> {m.times} times</span>}</li>)}
            </ul>
          ) : <p className="mt-3 text-[17px]">None of your answers matched a usual mistake.</p>}
          {said && <><h2 className="mt-8 font-headline text-[26px] font-bold tracking-[-0.025em]">Sure and right</h2><p className="mt-2 max-w-[46ch] text-[18px] leading-[1.55]">{said}</p></>}
          <button type="button" onClick={practise} disabled={busy} className="mt-8 min-h-12 rounded-full bg-[#1b1938] px-7 text-[17px] font-semibold text-white hover:bg-[#2f2b5c] disabled:opacity-60">
            {busy ? "Starting…" : next ? `Practise ${NAMES[next.section].toLowerCase()} next` : "Practise more"}
          </button>
          {error && <p role="alert" className="mt-3 text-[16px] text-[#b3152f]">It didn&apos;t start. {error}</p>}
        </div>
      </div></section>

      <section aria-labelledby="apt-review" className="mt-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="apt-review" className="font-headline text-[28px] font-bold tracking-[-0.03em]">Every question, worked</h2>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[16px]"><input type="checkbox" checked={onlyMissed} onChange={(e) => setOnlyMissed(e.target.checked)} className="size-[18px] accent-[#ffe14d]" />Only the ones I missed</label>
        </div>
        {shown.length === 0 && <p className="mt-4 text-[17px] text-[#e3dffb]">You missed none.</p>}
        <div className="mt-4 space-y-2.5">
          {shown.map((r) => (
            <details key={r.n} className="on-desk apt-review">
              <summary><span className="tabular-nums text-[#55537a]">{r.n}</span><span className="min-w-0 flex-1">{r.stem.length > 110 ? `${r.stem.slice(0, 107)}…` : r.stem}</span><span className={r.right ? "text-[#0a7547]" : "text-[#b3152f]"}>{r.right ? "Right" : r.choice === null ? "Skipped" : "Missed"}</span></summary>
              <div className="px-5 pb-7 sm:px-8"><p className="max-w-[60ch] text-[18px] leading-[1.55]">{r.stem}</p><Material question={r} /><Explained asked={r} /></div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
