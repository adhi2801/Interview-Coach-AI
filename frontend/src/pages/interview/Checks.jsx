// What a strong answer to this question does, and whether this one did: each
// point with the candidate's own words as the evidence. Older answers and
// questions without a list show nothing.

const STATES = {
  yes: { label: "Said", dot: "bg-good" },
  partly: { label: "Partly", dot: "bg-[#ffe14d]" },
  no: { label: "Missing", dot: "bg-[#ff8a70]" },
};

// `added`: points this try made that the first one didn't.
export default function Checks({ checks, added = [], id = "checks", className = "" }) {
  const known = Array.isArray(checks) ? checks.filter((c) => c?.text && STATES[c.met]) : [];
  if (!known.length) return null;
  const said = known.filter((c) => c.met === "yes").length;
  return (
    <section aria-labelledby={id} className={className}>
      <h3 id={id} className="font-headline text-[30px] font-bold tracking-[-0.025em] text-white">What a strong answer does</h3>
      <p className="mt-2 text-[16px] text-[#cdc9ec]">You said {said} of these {known.length}.</p>
      <ul className="mt-5 grid gap-5">
        {known.map((c) => {
          const state = STATES[c.met];
          return (
            <li key={c.text} className="grid gap-x-5 gap-y-1 sm:grid-cols-[6rem_minmax(0,1fr)]">
              <span className="flex items-center gap-2 self-start text-[16px] font-medium text-white sm:pt-px">
                <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${state.dot}`} />{state.label}
              </span>
              <span className="min-w-0">
                <span className="block text-[17px] leading-snug text-white">{c.text}{added.includes(c.text) && <span className="ml-2 whitespace-nowrap text-[15px] font-medium text-good">New this time</span>}</span>
                {c.quote && <q className="mt-1 block text-[17px] leading-snug text-[#cdc9ec] [font-family:var(--script)]">{c.quote}</q>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
