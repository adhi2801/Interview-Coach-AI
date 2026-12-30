// Records a run line by line, for the step-through view. Installed into the
// browser's Python the first time someone asks for it. Values are copied as
// plain data without calling the person's own code (a __repr__ of theirs could
// print or change something), and only what changed is kept.

export const MAX_STEPS = 10_000;

export const TRACE_SETUP = `
import ast as _ast, collections as _co, itertools as _it, json as _json, sys as _sys, time as _time, types as _types

class _Enough(BaseException):
    pass

_KEEP = 80       # items shown of one list
_PLAIN = {"decimal", "fractions", "datetime"}

class _Watch:
    def __init__(self, out, steps, seconds, size):
        self.out, self.max_steps, self.until, self.room = out, steps, _time.monotonic() + seconds, size
        self.steps, self.frames, self.live, self.ids = [], [], {}, {}
        self.known, self.cut, self.unwinding, self.main = [], None, None, None

    # ---- values as plain data
    def number(self, v):
        return self.ids.setdefault(id(v), len(self.ids) + 1)

    def copy(self, v, depth=0, seen=None, left=None):
        if v is None or v is True or v is False:
            return ["n", str(v)]
        t = type(v)
        if t is int:
            return ["n", str(v)] if v.bit_length() < 400 else ["n", f"a number of {v.bit_length()} bits"]
        if t is str:
            return ["s", v[:200], len(v)]
        if t in (float, complex, range) or t.__module__ in _PLAIN:
            return ["n", repr(v)[:80]]
        if t in (bytes, bytearray):
            return ["n", repr(bytes(v[:60]))]
        seen = {} if seen is None else seen
        left = [240] if left is None else left   # items copied for one variable
        for base, word in ((list, "list"), (tuple, "tuple"), (_co.deque, "deque"), (set, "set"), (frozenset, "set"), (dict, "dict")):
            if isinstance(v, base):
                break
        else:
            return self.thing(v, t, depth, seen, left)
        if id(v) in seen or depth > 3 or left[0] <= 0:
            return ["r", word, self.number(v), base.__len__(v)]
        seen[id(v)] = True
        n = self.number(v)
        if base is dict:
            rows = []
            for k, x in _it.islice(dict.items(v), _KEEP):
                left[0] -= 1
                rows.append([self.copy(k, depth + 1, seen, left), self.copy(x, depth + 1, seen, left)])
            got = ["d", t.__name__, n, dict.__len__(v), rows]
        else:
            items = []
            for x in _it.islice(base.__iter__(v), _KEEP):
                left[0] -= 1
                items.append(self.copy(x, depth + 1, seen, left))
            got = ["l", t.__name__ if base is tuple else word, n, base.__len__(v), items]
        del seen[id(v)]
        return got

    def thing(self, v, t, depth, seen, left):
        """An object of the person's own class: its fields. Anything else: its type."""
        if t.__module__ != "__main__":
            return ["x", t.__name__]
        if id(v) in seen or depth > 40 or left[0] <= 0:
            return ["r", t.__name__, self.number(v), 0]
        seen[id(v)] = True  # stays: a tree that loops back is drawn as a loop
        fields = []
        try:
            fields = list(object.__getattribute__(v, "__dict__").items())
        except AttributeError:
            pass
        for c in t.__mro__:
            slots = c.__dict__.get("__slots__", ())
            for s in (slots,) if isinstance(slots, str) else slots:
                d = c.__dict__.get(s)
                if isinstance(d, _types.MemberDescriptorType):
                    try:
                        fields.append((s, d.__get__(v, t)))
                    except AttributeError:
                        pass
        left[0] -= 1
        return ["o", t.__name__, self.number(v), [[str(k), self.copy(x, depth + 1, seen, left)] for k, x in fields[:12]]]

    def changes(self, scope, f):
        now, was, got = {}, self.known[f], {}
        for k, v in list(scope.items()):
            if k.startswith("__") or k.startswith(".") or isinstance(v, (_types.ModuleType, type)) or (callable(v) and type(v).__module__ != "__main__"):
                continue
            c = self.copy(v)
            now[k] = c
            if was.get(k) != c:
                got[k] = c
        for k in was:
            if k not in now:
                got[k] = None
        self.known[f] = now
        return got

    # ---- the run
    def keep(self, kind, frame, line, value=None):
        f = self.live[frame]
        step = {"k": kind, "l": line, "f": f, "o": self.out.tell(), "c": self.changes(frame.f_locals, f)}
        if f:
            g = self.changes(self.main.f_locals, 0)
            if g:
                step["g"] = g
        if value is not None:
            step["v"] = value
        self.steps.append(step)
        self.room -= 60 + sum(len(str(c)) for c in step["c"].values())
        if len(self.steps) >= self.max_steps:
            self.cut = "steps"
        elif self.room < 0:
            self.cut = "size"
        elif _time.monotonic() > self.until:
            self.cut = "time"
        if self.cut:
            raise _Enough

    def __call__(self, frame, event, arg):
        code = frame.f_code
        if self.cut or code.co_filename != "main.py" or (code.co_name.startswith("<") and code.co_name != "<module>"):
            return None
        if code.co_name != "<module>" and not code.co_flags & 1:
            return None  # the body of a class
        if frame not in self.live:
            above = frame.f_back
            while above is not None and above not in self.live:
                above = above.f_back
            self.live[frame] = len(self.frames)
            self.known.append({})
            self.frames.append({"name": "" if code.co_name == "<module>" else code.co_name, "up": self.live.get(above)})
            if self.main is None:
                self.main = frame
        if event == "call" and frame is not self.main:
            self.keep("call", frame, frame.f_lineno)
        return self.inside

    def inside(self, frame, event, arg):
        if self.cut:
            return None
        if event == "line":
            self.unwinding = None
            self.keep("line", frame, frame.f_lineno)
        elif event == "exception":
            self.unwinding = frame
        elif event == "return":
            if self.unwinding is not None and arg is None:
                self.unwinding = frame.f_back  # leaving because of an error, not a return
            elif frame is self.main:
                self.keep("end", frame, frame.f_lineno)
            else:
                self.keep("return", frame, frame.f_lineno, self.copy(arg))
        return self.inside

    def failed(self, e):
        """The step where an error nobody caught was raised."""
        at, tb = None, e.__traceback__
        while tb:
            if tb.tb_frame in self.live:
                at = tb
            tb = tb.tb_next
        words = f"{type(e).__name__}: {e}" if str(e) else type(e).__name__
        if at is not None and not self.cut:
            f = self.live[at.tb_frame]
            self.steps.append({"k": "error", "l": at.tb_lineno, "f": f, "o": self.out.tell(), "c": self.changes(at.tb_frame.f_locals, f), "v": words[:300]})

def _indexes(code):
    """Which names are used as a position in which list: nums[i], grid[r][c], text[lo:hi]."""
    found = {}
    def one(node):
        names = {n.id for n in _ast.walk(node) if isinstance(n, _ast.Name)}
        plain = all(isinstance(n, (_ast.Name, _ast.Constant, _ast.BinOp, _ast.Add, _ast.Sub, _ast.Load)) for n in _ast.walk(node))
        return names if plain and len(names) == 1 else set()
    tree = _ast.parse(code)
    for node in _ast.walk(tree):
        if not isinstance(node, _ast.Subscript):
            continue
        level, inner = 0, node.value
        while isinstance(inner, _ast.Subscript):
            level, inner = level + 1, inner.value
        if not isinstance(inner, _ast.Name) or level > 1:
            continue
        parts = [node.slice.lower, node.slice.upper] if isinstance(node.slice, _ast.Slice) else [node.slice]
        for p in parts:
            for name in one(p) if p is not None else ():
                rows = found.setdefault(inner.id, [[], []])[level]
                if name not in rows:
                    rows.append(name)
    # A midpoint, (lo + hi) // 2 in any of its forms: its two ends are positions too.
    halves = {}
    for node in _ast.walk(tree):
        if isinstance(node, _ast.Assign) and isinstance(node.targets[0], _ast.Name):
            inside = list(_ast.walk(node.value))
            names = {n.id for n in inside if isinstance(n, _ast.Name)}
            if len(names) == 2 and any(isinstance(n, (_ast.FloorDiv, _ast.RShift)) for n in inside) and not any(isinstance(n, (_ast.Call, _ast.Subscript, _ast.Mult)) for n in inside):
                halves[node.targets[0].id] = sorted(names)
    for levels in found.values():
        for rows in levels:
            rows += [n for m in list(rows) for n in halves.get(m, []) if n not in rows]
    return found

def trace_example(code, text, steps=${MAX_STEPS}, seconds=6, size=6_000_000):
    box = []
    def watch(out):
        box.append(_Watch(out, steps, seconds, size))
        return box[0]
    printed, trouble, ok = run_example(code, text, watch)
    w = box[0]
    try:
        indexes = _indexes(code)
    except SyntaxError:
        indexes = {}
    return _json.dumps({"steps": w.steps, "frames": w.frames, "indexes": indexes, "cut": w.cut, "stdout": printed, "stderr": "" if w.cut else trouble})
`;

/** The run as { steps, frames, indexes, cut, stdout, stderr }. `trace_example` must be installed. */
export function traceExample(python, code, input) {
  python.setStdin({ stdin: () => null });
  return JSON.parse(python.globals.get("trace_example")(code, input));
}
