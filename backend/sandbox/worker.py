"""Runs one program on each input, inside WebAssembly. Started by sandbox/__init__.py
with an empty environment: reads the job as JSON on standard input and prints a
line of JSON for "ready" and then for each result."""

import json
import os
import sys
import tempfile
import threading
from pathlib import Path

import wasmtime

MEMORY = 256 * 2**20
MOST_OUTPUT = 2**20
# QuickJS has its own way to read input; this gives it the ways Node has.
NODE = r"""
globalThis.require = (name) => {
  const all = () => (globalThis.__input ??= std.in.readAsString());
  const m = name.replace(/^node:/, "");
  if (m === "fs") return { readFileSync: (f, how) => {
    if (f !== 0 && f !== "/dev/stdin") throw new Error("ENOENT: no such file or directory, open '" + f + "'");
    const text = all();
    return how ? text : Object.assign(new String(text), { toString: () => text });
  } };
  if (m === "os") return { EOL: "\n" };
  if (m === "readline") return { createInterface: () => {
    const lines = () => { const t = all().split("\n"); if (t.at(-1) === "") t.pop(); return t.map((l) => l.replace(/\r$/, "")); };
    const on = {};
    const rl = { on(event, f) { (on[event] ??= []).push(f); return rl; }, close() {}, [Symbol.asyncIterator]: async function* () { yield* lines(); } };
    os.setTimeout(() => { if (on.line) for (const l of lines()) on.line.forEach((f) => f(l)); (on.close || []).forEach((f) => f()); }, 0);
    return rl;
  } };
  throw new Error("Cannot find module '" + name + "'");
};
globalThis.setTimeout = os.setTimeout; globalThis.clearTimeout = os.clearTimeout;
globalThis.process = {
  argv: ["node", "main.js"], env: {}, platform: "linux", exit: (code = 0) => std.exit(code), exitCode: 0,
  hrtime: { bigint: () => BigInt(Math.round(performance.now() * 1e6)) },
  stdout: { write: (text) => { std.out.puts(String(text)); return true; } },
  stderr: { write: (text) => { std.err.puts(String(text)); return true; } },
  stdin: { setEncoding() {}, resume() {}, on(event, f) { os.setTimeout(() => (event === "data" ? f(std.in.readAsString()) : event === "end" && os.setTimeout(f, 0)), 0); return this; } },
};
console.error = console.warn = (...all) => std.err.puts(all.join(" ") + "\n");
"""


class Output:
    """What a program printed, up to a limit; past it the program is stopped."""

    def __init__(self, stop):
        self.parts, self.size, self.stop = [], 0, stop

    def __call__(self, data):
        self.size += len(data)
        if self.size > MOST_OUTPUT:
            self.stop()
        else:
            self.parts.append(bytes(data))
        return len(data)

    def text(self):
        return b"".join(self.parts).decode("utf-8", "replace")


def run(engine, module, language, home, folder, text, limit):
    (folder / "input").write_bytes(text.encode())
    out, err = Output(engine.increment_epoch), Output(engine.increment_epoch)
    wasi = wasmtime.WasiConfig()
    wasi.stdin_file = str(folder / "input")
    wasi.stdout_custom, wasi.stderr_custom = out, err
    wasi.preopen_dir(str(folder / "work"), "/work", fs_mutable=False)
    if language == "python":
        wasi.argv = ["python", "/work/main.py"]
        wasi.env = [("PYTHONHOME", "/"), ("PYTHONDONTWRITEBYTECODE", "1")]
        wasi.preopen_dir(str(home / "python" / "lib"), "/lib", fs_mutable=False)
    else:
        wasi.argv = ["qjs", "--std", "-I", "/work/node.js", "/work/main.js"]
    store = wasmtime.Store(engine)
    store.set_wasi(wasi)
    store.set_limits(memory_size=MEMORY)
    store.set_epoch_deadline(1)
    linker = wasmtime.Linker(engine)
    linker.define_wasi()
    over = threading.Event()
    clock = threading.Timer(limit, lambda: (over.set(), engine.increment_epoch()))
    clock.start()
    ok, trouble = True, ""
    try:
        linker.instantiate(store, module).exports(store)["_start"](store)
    except wasmtime.ExitTrap as e:
        ok = e.code == 0
        if not ok and not err.size:
            trouble = f"Exited with code {e.code}"
    except wasmtime.Trap as e:
        ok = False
        full = e.trap_code == wasmtime.TrapCode.STACK_OVERFLOW
        trouble = ("Time limit exceeded" if over.is_set() else "Printed more than 1 MB, so it was stopped." if max(out.size, err.size) > MOST_OUTPUT
                   else "Too much recursion: the stack is full." if full else "The program crashed.")
    except wasmtime.WasmtimeError:
        ok, trouble = False, "The program crashed."
    finally:
        clock.cancel()
    return {"stdout": out.text(), "stderr": (err.text() + trouble).replace("/work/", ""), "ok": ok, "timed_out": over.is_set() and not ok}


def main():
    home = Path(sys.argv[1])
    if hasattr(os, "nice"):
        os.nice(10)  # answering people comes before running code
    config = wasmtime.Config()
    config.epoch_interruption = True
    job = json.loads(sys.stdin.buffer.read())
    engine = wasmtime.Engine(config)
    module = wasmtime.Module.deserialize_file(engine, str(home / f"{job['language']}.cwasm"))
    say = lambda what: print(json.dumps(what), flush=True)  # noqa: E731
    say("ready")
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        (folder / "work").mkdir()
        (folder / "work" / ("main.py" if job["language"] == "python" else "main.js")).write_bytes(job["code"].encode("utf-8", "replace"))
        if job["language"] == "javascript":
            (folder / "work" / "node.js").write_text(NODE, encoding="utf-8")
        for text in job["inputs"]:
            say(run(engine, module, job["language"], home, folder, text, job["limit"]))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
