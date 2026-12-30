// One question on its sheet, and the same question once it has been answered.
import { useEffect, useRef, useState } from "react";

function Material({ question }) {
  return (
    <>
      {question.table && (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full max-w-[34rem] border-collapse text-[17px] tabular-nums">
            <thead><tr>{question.table.head.map((h, i) => <th key={h} scope="col" className={`border-b-2 border-[#1b1938] py-2 font-semibold ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
            <tbody>{question.table.rows.map(([name, ...cells]) => (
              <tr key={name} className="border-b border-[#1b1938]/15">
                <th scope="row" className="py-2 text-left font-medium">{name}</th>
                {cells.map((c, i) => <td key={i} className="py-2 text-right">{c}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {question.code && <pre tabIndex={0} aria-label="Program" className="mt-5 overflow-x-auto rounded-lg bg-[#17103d] p-5 font-mono text-[16px] leading-[1.7] text-[#f1efff]">{question.code}</pre>}
    </>
  );
}

const button = "min-h-12 rounded-full px-6 text-[16px] font-semibold transition-colors disabled:opacity-45";

export function Question({ question, busy, onAnswer }) {
  const [choice, setChoice] = useState(null);
  const wide = !!(question.code || question.table); // the material beside the answers, so both are in view
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <section className="on-desk sheet"><div className="sheet-face p-6 sm:p-10">
      <h2 ref={heading} tabIndex={-1} className="max-w-[60ch] text-[21px] font-medium leading-[1.5] outline-none sm:text-[23px]">{question.stem}</h2>
      <div className={wide ? "grid gap-x-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]" : ""}>
      {wide && <div><Material question={question} /></div>}
      <fieldset disabled={busy} className={wide ? "mt-5" : "mt-7"}>
        <legend className="sr-only">Choose one answer</legend>
        <div className={`grid gap-2.5 sm:grid-cols-2 ${wide ? "lg:grid-cols-1" : ""}`}>
          {question.options.map((option, i) => (
            <label key={option} className="apt-option">
              <input type="radio" name="choice" checked={choice === i} onChange={() => setChoice(i)} />
              <span>{option}</span>
            </label>
          ))}
        </div>
      </fieldset>
      </div>
      <div className="mt-7 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || choice === null} onClick={() => onAnswer(choice, true)} className={`${button} bg-[#1b1938] text-white hover:bg-[#2f2b5c]`}>Answer, I&apos;m sure</button>
        <button type="button" disabled={busy || choice === null} onClick={() => onAnswer(choice, false)} className={`${button} border-2 border-[#1b1938] hover:bg-[#1b1938]/[0.07]`}>Answer, not sure</button>
        <button type="button" disabled={busy} onClick={() => onAnswer(null, false)} className={`${button} text-[#55537a] hover:text-[#1b1938]`}>Skip</button>
      </div>
    </div></section>
  );
}

/** The key, what the wrong choice says about the working, and the steps. */
export function Explained({ asked }) {
  return (
    <>
      <ul className="mt-6 grid gap-2.5 sm:grid-cols-2">
        {asked.options.map((option, i) => (
          <li key={option} className="apt-option" data-state={i === asked.answer ? "right" : i === asked.choice ? "wrong" : undefined}>
            <span>{option}</span>
            {(i === asked.answer || i === asked.choice) && <span className="ml-auto text-[15px]">{i === asked.answer ? (i === asked.choice ? "Your answer, right" : "Right answer") : "Your answer"}</span>}
          </li>
        ))}
      </ul>
      {asked.mistake && <p className="mt-6 text-[18px]">What this choice usually means: <mark className="apt-mark">{asked.mistake.charAt(0).toLowerCase() + asked.mistake.slice(1)}</mark>.</p>}
      <h3 className="mt-6 font-headline text-[20px] font-bold">Working</h3>
      <ol className="mt-2 space-y-1.5 text-[17px] leading-[1.65]">{asked.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
    </>
  );
}

export function Worked({ asked, last, onNext }) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <section className="on-desk sheet"><div className="sheet-face p-6 sm:p-10">
      <h2 ref={heading} tabIndex={-1} className="font-headline text-[30px] font-extrabold tracking-[-0.03em] outline-none">{asked.right ? "Right." : asked.choice === null ? "Skipped." : "Not this time."}</h2>
      <p className="mt-3 max-w-[60ch] text-[18px] leading-[1.55]">{asked.stem}</p>
      <Material question={asked} />
      <Explained asked={asked} />
      <button type="button" onClick={onNext} className={`${button} mt-8 bg-[#1b1938] text-white hover:bg-[#2f2b5c]`}>{last ? "See the result" : "Next question"}</button>
    </div></section>
  );
}

export { Material };
