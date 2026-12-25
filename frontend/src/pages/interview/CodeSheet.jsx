// The candidate's own code, on paper: the exact lines a question is about,
// with the line numbers they have in the file and a way to open them there.

export default function CodeSheet({ code, className = "", scrollClass = "" }) {
  if (!code?.text) return null;
  const lines = code.text.split("\n");
  const file = code.path.split("/").map(encodeURIComponent).join("/");
  const href = `https://github.com/${code.repo}/blob/${code.commit}/${file}#L${code.start}-L${code.end}`;
  const digits = String(code.end).length;
  return (
    <figure className={`min-w-0 overflow-hidden rounded-md bg-[#f4f5fb] text-[#1b1938] ${className}`}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-[#1b1938]/15 px-4 py-2.5 text-[15px]">
        <span className="min-w-0 break-all font-semibold">{code.path}</span>
        <a href={href} target="_blank" rel="noreferrer" className="shrink-0 text-[#4a32b8] underline underline-offset-2 hover:text-[#1b1938]">
          Lines {code.start} to {code.end}<span className="sr-only">, open on GitHub in a new tab</span>
        </a>
      </figcaption>
      <div tabIndex={0} role="region" aria-label={`Your code, ${code.path}`} className={`overflow-auto py-3 ${scrollClass}`}>
        <pre className="w-max min-w-full pr-5 font-mono text-[14px] leading-[1.6] [font-variant-ligatures:none] [tab-size:4]"><code>
          {lines.map((line, i) => (
            <span key={i} className="block">
              <span aria-hidden="true" className="sticky left-0 mr-4 inline-block select-none bg-[#f4f5fb] pl-4 pr-1 text-right text-[#64628a]"
                style={{ minWidth: `calc(${digits}ch + 1.25rem)` }}>{code.start + i}</span>
              {line || " "}
            </span>
          ))}
        </code></pre>
      </div>
    </figure>
  );
}
