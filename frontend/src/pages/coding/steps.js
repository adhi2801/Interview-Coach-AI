// Turns a recorded run (pyTrace.js) into what the step-through view shows at
// each step: the values, what the line before it did, and where each value
// was last set. Plain functions, no page.

/** A value the way Python would write it, cut to fit. */
export function short(v, room = 60) {
  const text = whole(v, room);
  return text.length > room ? `${text.slice(0, room - 1)}…` : text;
}

function whole(v, room) {
  const [type] = v;
  if (type === "n") return v[1];
  if (type === "s") return `'${v[1].replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("'", "\\'")}${v[2] > v[1].length ? "…" : ""}'`;
  if (type === "x") return `a ${v[1]}`;
  if (type === "r") return v[1] === "list" ? "[…]" : v[1] === "dict" || v[1] === "set" ? "{…}" : `${v[1]}(…)`;
  if (type === "o") return `${v[1]}(${some(v[3], room, ([k, x], left) => `${k}=${whole(x, left)}`, v[3].length)})`;
  if (type === "d") {
    const inside = some(v[4], room, ([k, x], left) => `${whole(k, left)}: ${whole(x, left)}`, v[3]);
    return v[1] === "dict" ? `{${inside}}` : `${v[1]}({${inside}})`;
  }
  const inside = some(v[4], room, whole, v[3]);
  if (v[1] === "list") return `[${inside}]`;
  if (v[1] === "set") return v[3] ? `{${inside}}` : "set()";
  if (v[1] === "tuple") return `(${inside}${v[3] === 1 ? "," : ""})`;
  return `${v[1]}([${inside}])`;
}

function some(items, room, write, size) {
  const out = [];
  let used = 0;
  for (const x of items) {
    if (used > room) break;
    out.push(write(x, room - used));
    used += out.at(-1).length + 2;
  }
  return out.join(", ") + (out.length < size ? (out.length ? ", …" : "…") : "");
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = (v) => v?.[0] === "n" || v?.[0] === "s";
export const isGrid = (v) => v?.[0] === "l" && v[1] !== "set" && v[4].length > 0 && v[4].every((r) => r[0] === "l" && r[1] !== "set" && r[4].length > 0 && r[4].every(plain));
export const isRow = (v) => v?.[0] === "l" && v[4].every((x) => x[0] !== "o" && x[0] !== "d");

/** Positions of the items that differ from the value before: "3", or "1,2" in a grid. */
export function changedItems(now, was) {
  const found = new Set();
  if (!was || now?.[0] !== was[0] || !["l", "d"].includes(now[0]) || now[1] !== was[1]) return found;
  if (now[1] === "set" || now[0] === "d") {
    const before = new Set(was[4].map((x) => JSON.stringify(x)));
    now[4].forEach((x, i) => { if (!before.has(JSON.stringify(x))) found.add(`${i}`); });
    return found;
  }
  const grid = isGrid(now) && isGrid(was);
  now[4].forEach((x, i) => {
    const old = was[4][i];
    if (grid && old) x[4].forEach((y, j) => { if (!same(y, old[4][j])) found.add(`${i},${j}`); });
    else if (!old || !same(x, old)) found.add(`${i}`);
  });
  return found;
}

/**
 * One entry per step:
 *   kind, line, frame   what happens at this step ("line": it is about to run)
 *   vars, globals       name -> { value, was, at }; `at` is the step it was set
 *   changed             names set since the step before
 */
export function readSteps(trace) {
  const now = trace.frames.map(() => ({}));
  return trace.steps.map((s, i) => {
    const changed = [];
    const put = (frame, changes, prefix) => {
      if (!Object.keys(changes).length) return;
      const next = { ...now[frame] };
      for (const [name, value] of Object.entries(changes)) {
        if (value === null) delete next[name];
        else { next[name] = { value, was: next[name]?.value, at: i }; changed.push({ name, value, was: next[name].was, ...prefix }); }
      }
      now[frame] = next;
    };
    put(s.f, s.c, {});
    if (s.g) put(0, s.g, { outside: true });
    return { kind: s.k, line: s.l, frame: s.f, out: s.o, returned: s.v, vars: now[s.f], globals: s.f ? now[0] : null, changed };
  });
}

/** The functions being run at a step, outermost first; the program itself is left out. */
export function callsAt(trace, step) {
  const names = [];
  for (let f = step.frame; f; f = trace.frames[f].up) names.unshift(trace.frames[f].name);
  return names;
}

/** What the step before did and what comes now, in a sentence or two. */
export function sentence(trace, steps, i) {
  const step = steps[i], before = steps[i - 1];
  const name = trace.frames[step.frame].name;
  const list = (cs, verb) => cs.slice(0, 3).map((c) => `${c.name} ${c.was && !verb ? "is now" : "is"} ${short(c.value, 40)}`).join(", ") + (cs.length > 3 ? `, and ${cs.length - 3} more changed` : "");
  if (step.kind === "call") return `${name} is called${step.changed.length ? ` with ${step.changed.filter((c) => !c.outside).slice(0, 4).map((c) => `${c.name} = ${short(c.value, 30)}`).join(", ")}` : ""}.`;
  if (step.kind === "return") return `${name} returns ${short(step.returned, 60)}.`;
  if (step.kind === "error") return `Line ${step.line} stops the program. ${step.returned}`;
  if (!before) return `Line ${step.line} runs first.`;
  const did = before.kind === "return" && before.frame !== step.frame ? `Back from ${trace.frames[before.frame].name}` : before.kind === "call" ? "" : `Line ${before.line} ran`;
  const what = step.changed.length ? list(step.changed) : "";
  const past = did && what ? `${did}: ${what}.` : did ? `${did}.` : "";
  return `${past}${step.kind === "end" ? " The program ends." : ` Line ${step.line} is next.`}`.trim();
}

/** How often each line ran: { line: [steps] }. */
export function runsByLine(steps) {
  const found = {};
  steps.forEach((s, i) => { if (s.kind === "line") (found[s.line] ||= []).push(i); });
  return found;
}

/** Where a function's current call is over: the first step back in whoever called it. */
export function afterCall(trace, steps, i) {
  const up = trace.frames[steps[i].frame].up;
  if (up == null) return null;
  const at = steps.findIndex((s, j) => j > i && s.frame === up);
  return at < 0 ? null : at;
}

/** The index variables that point into a list: { rows: [[name, i]], columns: [[name, i]] }. */
export function pointers(trace, name, scope) {
  const at = (names = []) => names.flatMap((n) => {
    const v = scope[n]?.value;
    return v?.[0] === "n" && /^-?\d{1,9}$/.test(v[1]) ? [[n, Number(v[1])]] : [];
  });
  const [rows, columns] = trace.indexes[name] || [];
  return { rows: at(rows), columns: at(columns) };
}

/** Names that hold one and the same list, dict, set or object. */
export function sharedWith(name, scope) {
  const id = (v) => (["l", "d", "o"].includes(v?.[0]) && v[1] !== "tuple" ? v[2] : null);
  const mine = id(scope[name].value);
  return mine == null ? [] : Object.keys(scope).filter((n) => n !== name && id(scope[n].value) === mine);
}

/** What is outside the function and not already in view inside it under the same name. */
export function outsideOnly(step) {
  const id = (v) => (["l", "d", "o"].includes(v[0]) ? v[2] : JSON.stringify(v));
  return Object.fromEntries(Object.entries(step.globals || {}).filter(([name, { value }]) => !step.vars[name] || id(step.vars[name].value) !== id(value)));
}

/** Rows of a grid that are the same list, so writing to one writes to all. */
export function repeatedRows(v) {
  if (!isGrid(v) || v[4][0][1] !== "list") return false;
  return new Set(v[4].map((r) => r[2])).size < v[4].length;
}

/** What had been printed by a step. Steps count bytes, as Python wrote them. */
export function printedAt(trace, step) {
  return new TextDecoder().decode(new TextEncoder().encode(trace.stdout).slice(0, step.out));
}

/**
 * A binary tree laid out for drawing: { nodes: [{x, y, label, id}], edges: [[a, b]] },
 * or null when the value isn't one. x and y count columns and rows.
 */
export function treeOf(v) {
  const field = (o, k) => o[3].find(([name]) => name === k)?.[1];
  if (v?.[0] !== "o" || !field(v, "left") || !field(v, "right")) return null;
  const nodes = [], edges = [];
  let column = 0;
  const walk = (o, y) => {
    if (o?.[0] !== "o") return null;
    const left = walk(field(o, "left"), y + 1);
    const label = o[3].find(([k, x]) => k !== "left" && k !== "right" && plain(x));
    const node = { x: column++, y, label: label ? short(label[1], 6) : "", id: o[2] };
    nodes.push(node);
    const right = walk(field(o, "right"), y + 1);
    if (left) edges.push([node, left]);
    if (right) edges.push([node, right]);
    return node;
  };
  walk(v, 0);
  return { nodes, edges, width: column, height: Math.max(...nodes.map((n) => n.y)) + 1 };
}

/** A linked list as { labels, loop, more }, or null when the value isn't one. */
export function chainOf(v) {
  if (v?.[0] !== "o" || !v[3].some(([k]) => k === "next")) return null;
  const items = [];
  let at = v;
  while (at?.[0] === "o") {
    const label = at[3].find(([k, x]) => k !== "next" && plain(x));
    items.push({ id: at[2], label: label ? short(label[1], 10) : at[1] });
    at = at[3].find(([k]) => k === "next")?.[1];
  }
  const back = at?.[0] === "r" ? items.find((x) => x.id === at[2]) : null;
  return { items, loop: back?.label ?? null, more: at?.[0] === "r" && !back };
}
