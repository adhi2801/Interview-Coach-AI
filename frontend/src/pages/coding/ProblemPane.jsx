// The coding room's left pane: the problem statement, its complexity
// targets, examples, and hints on request.
import { motion } from "motion/react";
import { Activity, Lightbulb } from "lucide-react";

export default function ProblemPane({ problem, hints, onHint }) {
  const examples = problem.sample_test_cases || [];
  const targets = [
    problem.time_complexity_target && `${problem.time_complexity_target} time`,
    problem.space_complexity_target && `${problem.space_complexity_target} space`,
  ].filter(Boolean);
  return (
    <section tabIndex={0} aria-label="Problem" className="h-full overflow-y-auto px-6 py-7 space-y-7 scrollbar-hide outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#5a3fd6]">
      <div>
        <h1 className="font-headline text-[34px] font-extrabold leading-none tracking-[-0.035em] text-[#1b1938] mb-2 ">{problem.title}</h1>
        {targets.length > 0 && (
          <p className="text-[15px] text-[#0a7547] mb-4">Aim for {targets.join(" and ")}.</p>
        )}
        <p className="text-[17px] text-[#1b1938] leading-[1.7] whitespace-pre-line">{problem.description}</p>
      </div>

      {(problem.input_format || problem.output_format) && (
        <dl className="space-y-3 text-[17px]">
          {problem.input_format && (
            <div><dt className="text-[15px] text-[#55537a] mb-1">Input</dt><dd className="text-[#1b1938] leading-relaxed">{problem.input_format}</dd></div>
          )}
          {problem.output_format && (
            <div><dt className="text-[15px] text-[#55537a] mb-1">Output</dt><dd className="text-[#1b1938] leading-relaxed">{problem.output_format}</dd></div>
          )}
        </dl>
      )}

      {problem.constraints?.length > 0 && (
        <div>
          <h2 className="mb-2 font-headline text-[19px] font-bold">Constraints</h2>
          <ul className="space-y-1.5">
            {problem.constraints.map((c, i) => (
              <li key={i} className="text-[15px] font-mono text-[#1b1938] flex items-start gap-2.5">
                <span aria-hidden="true" className="w-1 h-1 rounded-full bg-[#55537a] mt-2 shrink-0" />{c}
              </li>
            ))}
          </ul>
        </div>
      )}

      {examples.length > 0 && (
        <div>
          <h2 className="mb-2 font-headline text-[19px] font-bold">Examples</h2>
          <ol className="space-y-2.5">
            {examples.map((tc, idx) => (
              <li key={idx} className="rounded-lg bg-[#1b1938]/[0.06] p-4">
                <p className="text-[15px] text-[#55537a] mb-1.5">Example {idx + 1}</p>
                <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-[15px]">
                  <dt className="text-[#55537a]">Input</dt><dd className="font-mono text-[#1b1938] whitespace-pre-wrap break-all">{tc.input}</dd>
                  <dt className="text-[#55537a]">Output</dt><dd className="font-mono text-[#1b1938] whitespace-pre-wrap break-all">{tc.expected_output}</dd>
                </dl>
              </li>
            ))}
          </ol>
        </div>
      )}

      <section aria-labelledby="coding-hints" className="pt-5 border-t border-[#1b1938]/15 space-y-3">
        <h2 id="coding-hints" className="text-[16px] font-semibold text-[#1b1938] flex items-center gap-2">
          <Lightbulb size={14} aria-hidden="true" className="text-[#8a3a12]" /> Hints
        </h2>
        {hints.cards.length === 0 && (
          <p className="text-[16px] text-[#1b1938] leading-relaxed">A hint looks at your current code and nudges you toward the next step without giving the answer.</p>
        )}
        {hints.cards.length > 0 && (
          <ol className="space-y-2">
            {hints.cards.map((hint, i) => (
              <motion.li key={i} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}
                className="border-l-4 border-[#ffe14d] pl-3 text-[16px] text-[#55537a] leading-relaxed">
                <span className="block text-[15px] text-[#8a3a12] mb-0.5">Hint {i + 1}</span>{hint}
              </motion.li>
            ))}
          </ol>
        )}
        {hints.error && (
          <p role="alert" className="text-[15px] text-[#8a3a12]">Couldn't get a hint just now. Try again in a moment.</p>
        )}
        <button type="button" onClick={onHint} disabled={hints.loading}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#1b1938]/35 text-[15px] text-[#55537a] hover:text-[#1b1938] hover:bg-[#1b1938]/[0.07] disabled:opacity-60 transition-colors">
          {hints.loading ? <><Activity size={12} aria-hidden="true" className="animate-spin" /> Thinking of a hint…</> : hints.cards.length ? "Another hint" : "Get a hint"}
        </button>
      </section>
    </section>
  );
}
