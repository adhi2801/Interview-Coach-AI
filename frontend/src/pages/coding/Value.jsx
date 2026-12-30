// One variable, drawn by what it is: a list as cells with the index variables
// standing under them, a grid, a dictionary, a tree, a linked list. Items set
// by the last line are highlighted.
import { changedItems, chainOf, isGrid, isRow, pointers, repeatedRows, sharedWith, short, treeOf } from "./steps";

const MARK = "bg-[#ffe14d]";
const more = (v) => v[3] - v[4].length;

function Cells({ items, marked, under, indexed }) {
  return (
    <div className="flex flex-wrap gap-y-1.5 font-mono text-[15px]">
      {items.map((x, i) => (
        <div key={i} className="-ml-px flex flex-col items-center">
          <span className={`grid h-9 min-w-9 place-items-center border border-[#1b1938]/45 px-2 ${marked.has(`${i}`) ? MARK : "bg-white"}`}>{x}</span>
          {indexed && <span className="text-[14px] leading-5 text-[#55537a]">{i}</span>}
          {under[i] && <span className="px-1 text-[15px] font-bold leading-5 text-[#b3152f]">{under[i].join(" ")}</span>}
        </div>
      ))}
    </div>
  );
}

// Positions past either end are said in words: they are often the bug.
function Outside({ at, size, what = "" }) {
  const out = at.filter(([, i]) => i < 0 || i >= size);
  if (!out.length) return null;
  return <p className="mt-1 text-[15px] text-[#b3152f]">{out.map(([n, i]) => `${n} is ${i}, ${i < 0 ? `counting ${what}from the end` : i === size ? `one past the last ${what || "item"}`.trimEnd() : `past the last ${what || "item"}`.trimEnd()}`).join("; ")}</p>;
}

const byPosition = (at) => at.reduce((all, [name, i]) => { (all[i] ||= []).push(name); return all; }, {});

function Grid({ v, marked, at }) {
  const rows = byPosition(at.rows), columns = byPosition(at.columns);
  const width = Math.max(...v[4].map((r) => r[4].length));
  return (
    <div className="overflow-x-auto pb-1" tabIndex={0} role="group" aria-label="Grid">
      <table className="border-separate border-spacing-0 font-mono text-[15px]">
        <thead>
          <tr><td />{Array.from({ length: width }, (_, j) => <th key={j} scope="col" className="px-1 text-center text-[14px] font-normal text-[#55537a]">{columns[j] && <span className="block font-bold text-[#b3152f]">{columns[j].join(" ")}</span>}{j}</th>)}</tr>
        </thead>
        <tbody>
          {v[4].map((r, i) => (
            <tr key={i}>
              <th scope="row" className="whitespace-nowrap pr-2 text-right text-[14px] font-normal text-[#55537a]">{rows[i] && <span className="mr-1.5 font-bold text-[#b3152f]">{rows[i].join(" ")}</span>}{i}</th>
              {r[4].map((x, j) => <td key={j} className={`h-9 min-w-9 border border-[#1b1938]/30 px-2 text-center ${marked.has(`${i},${j}`) ? MARK : "bg-white"}`}>{short(x, 14)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Tree({ tree, name }) {
  const [w, h] = [46, 58];
  const px = (n) => [n.x * w + w / 2, n.y * h + 22];
  return (
    <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={`${name}, drawn as a tree`}>
      <svg width={tree.width * w} height={tree.height * h - 10} role="img" aria-label={`Tree with ${tree.nodes.length} nodes`}>
        {tree.edges.map(([a, b]) => { const [x1, y1] = px(a), [x2, y2] = px(b); return <line key={`${a.id}-${b.id}`} {...{ x1, y1, x2, y2 }} stroke="#1b1938" strokeWidth="1.5" />; })}
        {tree.nodes.map((n) => { const [x, y] = px(n); return (
          <g key={n.id}><circle cx={x} cy={y} r="19" fill="#fff" stroke="#1b1938" strokeWidth="1.5" /><text x={x} y={y + 5} textAnchor="middle" fontSize="14" fill="#1b1938" className="font-mono">{n.label}</text></g>
        ); })}
      </svg>
    </div>
  );
}

function Chain({ chain }) {
  return (
    <>
      <ol className="flex flex-wrap items-center gap-y-2 font-mono text-[15px]">
        {chain.items.map((x, i) => (
          <li key={x.id} className="flex items-center">
            {i > 0 && <svg aria-hidden="true" width="26" height="12"><path d="M2 6h19m-5-4 5 4-5 4" fill="none" stroke="#1b1938" strokeWidth="1.5" /></svg>}
            <span className="grid h-9 min-w-9 place-items-center rounded-full border border-[#1b1938]/45 bg-white px-3">{x.label}</span>
          </li>
        ))}
      </ol>
      {(chain.loop || chain.more) && <p className="mt-1 text-[15px] text-[#b3152f]">{chain.loop ? `The last one points back to ${chain.loop}, so this never ends.` : "It goes on after this."}</p>}
    </>
  );
}

function Pairs({ rows, marked }) {
  return (
    <dl className="grid max-w-full grid-cols-[auto_minmax(0,1fr)] gap-x-3 font-mono text-[15px]">
      {rows.map(([k, x], i) => (
        <div key={i} className="col-span-2 grid grid-cols-subgrid border-b border-[#1b1938]/15">
          <dt className="py-1 font-medium">{k}</dt><dd className={`justify-self-start break-all px-1.5 py-1 ${marked.has(`${i}`) ? MARK : ""}`}>{x}</dd>
        </div>
      ))}
    </dl>
  );
}

function Drawing({ name, v, was, at, justSet }) {
  const marked = justSet ? changedItems(v, was) : new Set();
  const tree = treeOf(v);
  const chain = !tree && chainOf(v);
  if (tree) return <Tree tree={tree} name={name} />;
  if (chain) return <Chain chain={chain} />;
  if (isGrid(v)) {
    return (
      <>
        <Grid v={v} marked={marked} at={at} />
        <Outside at={at.rows} size={v[3]} what="row " /><Outside at={at.columns} size={v[4][0][3]} what="column " />
        {repeatedRows(v) && <p className="mt-1 text-[15px] text-[#b3152f]">Some of these rows are one and the same list: changing one changes the others.</p>}
      </>
    );
  }
  if (v[0] === "s" && at.rows.length && v[1]) {
    return <><Cells items={[...v[1].slice(0, 80)].map((c) => (c === " " ? "␣" : c))} marked={new Set()} under={byPosition(at.rows)} indexed /><Outside at={at.rows} size={v[2]} what="character " /></>;
  }
  if (v[0] === "l" && v[3] && isRow(v)) {
    return (
      <>
        <Cells items={v[4].map((x) => short(x, 22))} marked={marked} under={v[1] === "set" ? {} : byPosition(at.rows)} indexed={v[1] !== "set"} />
        {more(v) > 0 && <p className="mt-1 text-[15px] text-[#55537a]">and {more(v).toLocaleString("en-US")} more</p>}
        {v[1] !== "set" && <Outside at={at.rows} size={v[3]} />}
      </>
    );
  }
  if (v[0] === "d" && v[3]) return <><Pairs rows={v[4].map(([k, x]) => [short(k, 24), short(x, 90)])} marked={marked} />{more(v) > 0 && <p className="mt-1 text-[15px] text-[#55537a]">and {more(v).toLocaleString("en-US")} more</p>}</>;
  if (v[0] === "o" && v[3].length) return <Pairs rows={v[3].map(([k, x]) => [k, short(x, 90)])} marked={new Set()} />;
  return null; // said on its own line already
}

const KIND = { l: (v) => `${v[1]} of ${v[3]}`, d: (v) => `${v[1]} of ${v[3]}`, o: (v) => v[1], s: (v) => (v[2] > 60 ? `${v[2]} characters` : "") };

export default function Value({ name, held, trace, scope, justSet, setBy, onFind }) {
  const v = held.value;
  const drawing = Drawing({ name, v, was: held.was, at: pointers(trace, name, scope), justSet });
  const twins = sharedWith(name, scope);
  return (
    <li className="border-t border-[#1b1938]/15 py-3 first:border-t-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-mono text-[16px] font-bold">{name}</span>
        {drawing ? <span className="text-[15px] text-[#55537a]">{KIND[v[0]]?.(v)}</span>
          : <code className={`break-all rounded-sm px-1.5 font-mono text-[16px] ${justSet ? MARK : ""}`}>{short(v, 160)}</code>}
        {setBy && <button type="button" onClick={onFind} className="ml-auto min-h-8 text-[15px] text-[#4a35b0] underline decoration-[#4a35b0]/40 underline-offset-4 hover:decoration-[#4a35b0]">{setBy}<span className="sr-only">: go to where {name} was last set</span></button>}
      </div>
      {drawing && <div className="mt-2">{drawing}</div>}
      {twins.length > 0 && <p className="mt-1 text-[15px] text-[#55537a]">The same {v[0] === "l" ? v[1] : v[0] === "d" ? "dict" : "object"} as {twins.join(" and ")}: changing one changes both.</p>}
    </li>
  );
}
