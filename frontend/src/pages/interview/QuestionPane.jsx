import CodeSheet from "./CodeSheet";
import { formatCategory } from "./constants";

// Above the sheet: the scenario, what is being asked (the largest thing on
// the screen after your own words), and beside it the constraints, or the
// candidate's own code when that is what the question is about. It takes the
// height it needs; the sheet below gives way, down to a few
// lines, and past that the column scrolls.
export default function QuestionPane({
  question, category, scenario, constraints, ask, code, personaMeta,
}) {
  const hasConstraints = Boolean(scenario) && constraints?.length > 0;
  return (
    <div tabIndex={0} role="region" aria-label="Interview question"
      className={`shrink-0 ${code ? "overflow-y-auto lg:max-h-[54%]" : ""}`}>
      <div className={`grid gap-x-12 gap-y-6 ${code ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]" : hasConstraints ? "xl:grid-cols-[minmax(0,1fr)_19rem]" : ""}`}>
        <div className="min-w-0">
          <p className="text-[15px] font-medium text-[#cdc9ec]">
            {formatCategory(category)}<span className="sr-only"> question</span>
          </p>
          {scenario ? (
            <>
              <p className="mt-2 max-w-[74ch] text-pretty text-[16px] leading-relaxed text-[#e3dffb] md:text-[17px]">{scenario}</p>
              {ask && (
                <div className="mt-4">
                  <p className="text-[15px] font-medium" style={{ color: "color-mix(in oklab, var(--accent) 60%, white)" }}>{personaMeta.askLabel}</p>
                  <h1 className="mt-1 max-w-[38ch] text-pretty font-headline text-[25px] font-bold leading-[1.14] tracking-[-0.025em] text-white md:text-[32px] [@media(max-height:820px)]:text-[24px]">{ask}</h1>
                </div>
              )}
            </>
          ) : (
            <h1 className="mt-2 max-w-[38ch] text-pretty font-headline text-[25px] font-bold leading-[1.14] tracking-[-0.025em] text-white md:text-[32px] [@media(max-height:820px)]:text-[24px]">{question}</h1>
          )}
        </div>

        {code && <CodeSheet code={code} scrollClass="max-h-[22rem] lg:max-h-[min(19rem,36vh)]" />}

        {hasConstraints && !code && (
          <div className="xl:border-l xl:border-white/20 xl:pl-6">
            <h2 className="text-[15px] font-medium text-[#cdc9ec]">Constraints</h2>
            <ul className="mt-2 grid gap-2.5">
              {constraints.map((c, i) => (
                <li key={i} className="text-[16px] font-medium leading-snug text-white">{c}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
