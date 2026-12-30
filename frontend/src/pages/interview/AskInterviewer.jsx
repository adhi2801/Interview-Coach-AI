// Ask the interviewer something before you answer. What they say stays on the
// sheet, because it holds: the grader is told the same.
import { useEffect, useId, useRef, useState } from "react";

export default function AskInterviewer({ exchanges, left, onAsk }) {
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const input = useRef(null);
  const id = useId();
  useEffect(() => { input.current?.focus(); }, []);

  const send = async (e) => {
    e.preventDefault();
    const asked = text.trim();
    if (asked.length < 3 || waiting) return;
    setWaiting(true);
    setError("");
    try {
      await onAsk(asked);
      setText("");
    } catch (err) {
      setError(err.message || "The interviewer didn't hear that. Try again.");
    }
    setWaiting(false);
    input.current?.focus();
  };

  return (
    <section aria-label="Questions to the interviewer" className="mx-5 mt-4 max-h-[14rem] shrink-0 overflow-y-auto rounded-lg bg-[#1b1938]/[0.06] px-4 py-3 md:mx-9">
      <dl aria-live="polite" className="grid gap-2.5 text-[16px] leading-snug text-[color:var(--ink)] [&:not(:empty)]:mb-3">
        {exchanges.map((x) => (
          <div key={x.asked + x.reply}>
            <dt className="text-[color:var(--ink-soft)]">{x.asked}</dt>
            <dd className="mt-0.5 font-medium">{x.reply}</dd>
          </div>
        ))}
      </dl>
      {left > 0 ? (
        <form onSubmit={send}>
          <label htmlFor={id} className="block text-[15px] font-medium text-[color:var(--ink)]">Ask about numbers, scope or what already exists</label>
          <div className="mt-1.5 flex gap-2">
            <input ref={input} id={id} value={text} onChange={(e) => setText(e.target.value)} maxLength={300} readOnly={waiting} autoComplete="off"
              className="h-11 min-w-0 flex-1 rounded-lg border border-[#1b1938]/45 bg-white px-3 text-[16px] text-[color:var(--ink)] outline-none focus:border-[#5a3fd6] focus:ring-2 focus:ring-[#5a3fd6]/30" />
            <button type="submit" disabled={waiting || text.trim().length < 3}
              className="h-11 shrink-0 rounded-lg bg-[#1b1938] px-4 text-[15px] font-semibold text-white hover:bg-[#3a3570] disabled:bg-[#1b1938]/12 disabled:text-[color:var(--ink-soft)]">
              {waiting ? "Asking…" : "Ask"}
            </button>
          </div>
          {error && <p role="alert" className="mt-2 text-[15px] text-[#9c2412]">{error}</p>}
        </form>
      ) : <p className="text-[15px] text-[color:var(--ink-soft)]">That's all they'll answer. Work with what you have.</p>}
    </section>
  );
}
