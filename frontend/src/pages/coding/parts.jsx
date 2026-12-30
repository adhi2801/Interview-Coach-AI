// Small pieces shared by the panels that show a run.
import { firstDifference } from "./pyExamples";

// Where to look, once there is more than one line to compare.
export function Difference({ actual, expected }) {
  const found = !!actual && /\n/.test(expected.trim()) && firstDifference(actual, expected);
  if (!found) return null;
  return (
    <p className="mt-1.5 break-words text-[15px] text-white">
      First difference on line {found.line}: {found.wanted === null ? "nothing more was expected" : <>expected <code className="font-mono text-emerald-300">{found.wanted || "an empty line"}</code></>},{" "}
      {found.got === null ? "but your output ends there." : <>got <code className="font-mono text-rose-200">{found.got || "an empty line"}</code>.</>}
    </p>
  );
}

export const StepButton = ({ className = "", ...props }) => (
  <button type="button" {...props} className={`min-h-8 text-[15px] text-[#c9bcff] underline decoration-[#c9bcff]/40 underline-offset-4 hover:text-white disabled:opacity-60 ${className}`}>Step through it</button>
);
