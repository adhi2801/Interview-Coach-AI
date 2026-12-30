// How one example is run by the Python in the browser, so that it behaves
// like the judge: a fresh __main__, the example on standard input, and what
// was printed compared the way backend/code_executor.py does.

// Installed once; run_example(code, text) returns [stdout, stderr, ok].
export const SETUP = `
import io, sys, traceback, types

class _Out(io.BytesIO):
    def write(self, data):
        if self.tell() > 1_000_000:
            raise RuntimeError("Printed more than 1 MB, so it was stopped.")
        return super().write(data)

def make_input(program, size):
    import random
    scope = {}
    exec(program, scope)
    return scope["make"](random.Random(1), size)

def run_example(code, text, watch=None):
    out, err = _Out(), _Out()
    kept = sys.stdin, sys.stdout, sys.stderr, sys.modules["__main__"]
    main = types.ModuleType("__main__")
    main.__file__ = "main.py"
    # Copying values for the step-through needs a little room of its own.
    sys.setrecursionlimit(1150 if watch else 1000)
    sys.stdin = io.TextIOWrapper(io.BytesIO(text.encode()), encoding="utf-8")
    sys.stdout = io.TextIOWrapper(out, encoding="utf-8", write_through=True)
    sys.stderr = io.TextIOWrapper(err, encoding="utf-8", write_through=True)
    sys.modules["__main__"] = main
    ok, trouble = True, ""
    watching = watch(out) if watch else None
    try:
        program = compile(code, "main.py", "exec")
        sys.settrace(watching)
        exec(program, main.__dict__)
    except SystemExit as e:
        if e.code not in (None, 0):
            ok, trouble = False, e.code if isinstance(e.code, str) else f"Exited with code {e.code}"
    except BaseException as e:
        sys.settrace(None)
        ok = False
        if watching:
            watching.failed(e)
        frames = e.__traceback__.tb_next  # leaves this function out
        trouble = "".join(traceback.format_exception(type(e), e, frames))
    finally:
        sys.settrace(None)
        # Read before the streams are let go: that closes them.
        printed, complaints = (b.getvalue().decode("utf-8", "replace") for b in (out, err))
        sys.stdin, sys.stdout, sys.stderr, sys.modules["__main__"] = kept
    return [printed, complaints + trouble, ok]
`;

export function runExample(python, code, input) {
  // For programs that read file 0 themselves instead of using sys.stdin.
  let left = input;
  python.setStdin({ stdin: () => { const chunk = left; left = null; return chunk; } });
  const answer = python.globals.get("run_example")(code, input);
  const [stdout, stderr, ok] = answer.toJs();
  answer.destroy();
  return { stdout, stderr, ok };
}

function lines(text) {
  const all = text.trim().replace(/\r\n/g, "\n").split("\n").map((l) => l.trimEnd());
  while (all.length && !all.at(-1)) all.pop();
  return all.join("\n");
}

export const sameOutput = (a, b) => lines(a) === lines(b);

/** The first line that differs, counted from 1, by the same rules; null if none does. */
export function firstDifference(actual, expected) {
  const [got, wanted] = [actual, expected].map((t) => (lines(t) ? lines(t).split("\n") : []));
  for (let i = 0; i < Math.max(got.length, wanted.length); i++) {
    if (got[i] !== wanted[i]) return { line: i + 1, got: got[i] ?? null, wanted: wanted[i] ?? null };
  }
  return null;
}

// Things a browser can't do but the judge can: its verdict is the one that counts.
export const needsJudge = (stderr) => /can't start new thread|ModuleNotFoundError|ImportError|\bOSError\b|NotImplementedError|Pyodide/.test(stderr);
