"""
Downloads the two WebAssembly programs the sandbox runs, checks them against
the checksums below, and compiles them for this machine:

    python -m sandbox.fetch

Runs in the Docker build and in CI. Does nothing when all is there.
"""

import hashlib
import io
import platform
import shutil
import sys
import urllib.request
import zipfile

import wasmtime

from sandbox import HOME

SOURCES = {
    # Python 3.14, as in the browser and on the judge.
    "python": ("https://github.com/brettcannon/cpython-wasi-build/releases/download/v3.14.11/python-3.14.11-wasi_sdk-24.zip",
               "b14b2a33a64ab8b48cc21ab0fcc87d6164de8b60edb174d75a031ccea5112a81"),
    "javascript": ("https://github.com/quickjs-ng/quickjs/releases/download/v0.19.0/qjs-wasi.wasm",
                   "bfc10fe54bea5428cc25c90284eefa06e91f48ec57c4c5c2407f838da61d4f22"),
}
# Compiles the standard library once, inside the sandbox, so that a program's
# imports are read ready-made. "unchecked": files are never written to later.
COMPILE = "import compileall, py_compile; compileall.compile_dir('/lib/python3.14', quiet=2, invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH)"


def download(url: str, sha256: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as answer:  # noqa: S310 - the two https addresses above
        data = answer.read()
    if hashlib.sha256(data).hexdigest() != sha256:
        raise SystemExit(f"{url} is not the file we checked. Nothing was installed.")
    return data


def compile_library(engine, module):
    wasi = wasmtime.WasiConfig()
    wasi.argv, wasi.env = ["python", "-c", COMPILE], [("PYTHONHOME", "/")]
    wasi.preopen_dir(str(HOME / "python" / "lib"), "/lib")
    store = wasmtime.Store(engine)
    store.set_wasi(wasi)
    store.set_epoch_deadline(1)
    linker = wasmtime.Linker(engine)
    linker.define_wasi()
    try:
        linker.instantiate(store, module).exports(store)["_start"](store)
    except wasmtime.ExitTrap as e:
        if e.code:
            raise


def works(engine, language) -> bool:
    """False too when wasmtime was updated or the machine is another one."""
    try:
        wasmtime.Module.deserialize_file(engine, str(HOME / f"{language}.cwasm"))
        return True
    except wasmtime.WasmtimeError:
        return False


def main():
    config = wasmtime.Config()
    config.epoch_interruption = True  # as in worker.py, or the files don't load there
    if sys.platform == "linux" and platform.machine() == "x86_64":
        # For any such processor, not this one's extras: the image is built on
        # one machine and runs on another, too small to compile it again.
        config.target = "x86_64-unknown-linux-gnu"
    engine = wasmtime.Engine(config)
    HOME.mkdir(parents=True, exist_ok=True)
    for language, (url, sha256) in SOURCES.items():
        if works(engine, language):
            print(f"{language}: ready")
            continue
        raw = HOME / f"{language}.wasm"
        if raw.exists():  # only compiled for another machine, or by another wasmtime
            (HOME / f"{language}.cwasm").write_bytes(wasmtime.Module.from_file(engine, str(raw)).serialize())
            print(f"{language}: compiled again")
            continue
        data = download(url, sha256)
        if language == "python":
            shutil.rmtree(HOME / "python", ignore_errors=True)
            with zipfile.ZipFile(io.BytesIO(data)) as files:
                files.extractall(HOME / "python")
                program = next(n for n in files.namelist() if n.endswith(".wasm"))
            data = (HOME / "python" / program).read_bytes()
            (HOME / "python" / program).unlink()
        module = wasmtime.Module(engine, data)
        if language == "python":
            compile_library(engine, module)
        raw.write_bytes(data)
        (HOME / f"{language}.cwasm").write_bytes(module.serialize())  # last: it is what "ready" looks for
        print(f"{language}: downloaded and compiled")


if __name__ == "__main__":
    main()
