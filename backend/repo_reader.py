# backend/repo_reader.py
# Reads a public GitHub repository and picks the pieces of code worth asking
# about. Nothing from it is ever run.
#
# The address is only used for the owner and the name; requests go to two fixed
# GitHub hosts and never follow a redirect, so it cannot point the server
# anywhere else. One API call per repository (without a token GitHub allows 60
# an hour): the file list, pinned to a commit. The files themselves come from
# the raw host at that commit, so the line numbers stay right.

from __future__ import annotations

import os
import re
import threading
import time
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from urllib.parse import quote

import httpx2
import structlog

logger = structlog.get_logger()

API = "https://api.github.com"
RAW = "https://raw.githubusercontent.com"

MAX_LISTING_BYTES = 8_000_000  # GitHub itself stops at 7 MB
MIN_FILE_BYTES, MAX_FILE_BYTES = 400, 120_000
MAX_FILES = 8
MAX_PER_FILE = 2
MAX_PIECES = 8
MAX_PIECE_CHARS = 1_900
MIN_LINES, MAX_LINES = 7, 40
MAX_LINE_CHARS = 180  # longer ones are data or minified
TIMEOUT_S = 8.0
KEEP_S = 15 * 60  # between looking at a repository and starting on it
KEEP_MAX = 50

LANGUAGES = {
    "py": "Python", "js": "JavaScript", "jsx": "JavaScript", "mjs": "JavaScript", "ts": "TypeScript", "tsx": "TypeScript",
    "java": "Java", "kt": "Kotlin", "go": "Go", "rs": "Rust", "c": "C", "cc": "C++", "cpp": "C++", "cxx": "C++",
    "h": "C++", "hpp": "C++", "cs": "C#", "rb": "Ruby", "php": "PHP", "swift": "Swift", "scala": "Scala", "dart": "Dart",
}

_ADDRESS = re.compile(
    r"^(?:https?://)?(?:www\.)?github\.com/(?P<owner>[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/(?P<name>[A-Za-z0-9._-]{1,100})(?:[/?#].*)?$")
_SKIPPED_DIRS = {
    "node_modules", "vendor", "deps", "bench", "benchmarks", "third_party", "thirdparty", "external", "dist", "build", "out", "target", "venv", "env",
    "site-packages", "__pycache__", "migrations", "alembic", "generated", "gen", "assets", "static", "public", "docs", "doc",
    "examples", "example", "test", "tests", "__tests__", "spec", "e2e", "fixtures", "testdata", "locale", "locales", "i18n",
}
_SKIPPED_FILES = re.compile(r"(\.min\.|\.d\.ts$|\.config\.|_pb2|\.pb\.|\.generated\.|(^|[._-])(test|spec)s?[._]|^conftest|^setup\.py$|^__init__\.py$)", re.I)
_TELLING_NAMES = re.compile(
    r"(engine|service|server|core|main|app|api|route|handler|auth|queue|cache|store|database|db|repo|model|train|eval|"
    r"pipeline|worker|sched|pars|client|sync|index|search|manager|util|hook|context)", re.I)

# A line that begins a function, method or class, in any of the languages above.
_DEFINITION = re.compile(r"""^(?P<indent>[ \t]*)(?:
    (?:async[ ]+)?def[ ]\w+ | class[ ]\w+                                            # Python, Ruby
  | (?:export[ ]+)?(?:default[ ]+)?(?:abstract[ ]+)?(?:async[ ]+)?(?:function\b|class[ ])  # JavaScript
  | (?:export[ ]+)?const[ ]\w+[ ]*(?::[^=]+)?=[ ]*(?:async[ ]*)?(?:\([^)]*\)|\w+)[ ]*(?::[^=]+)?=>
  | func[ ]                                                                          # Go, Swift
  | (?:pub(?:\([^)]*\))?[ ]+)?(?:async[ ]+)?(?:fn[ ]\w|impl[ <])                       # Rust
  | (?:(?:public|private|protected|internal|static|final|override|suspend|virtual|async|inline|open)[ ]+)+[\w<>\[\],.?*&: ]*\w+[ ]*\(
  | (?:suspend[ ]+)?fun[ ]                                                           # Kotlin
)""", re.X)
# "type name(...)": only where that is how functions are written.
_TYPED_DEFINITION = re.compile(r"^[ \t]*[A-Za-z_][\w:<>,*& ]*[ *&]\w[\w:~]*\([^;]*\)[ ]*(?:const[ ]*)?\{?[ ]*$")
_TYPED_LANGUAGES = {"C", "C++", "Java", "C#", "Dart"}
_NOT_DEFINITION = re.compile(r"^\s*(?:return|if|else|for|while|switch|catch|throw|new|await|yield|raise|case|do|delete)\b")

# What makes code worth discussing: a decision, a failure handled, shared state.
_DECISIONS = re.compile(
    r"\b(if|elif|else|for|while|try|except|catch|finally|raise|throw|retry|timeout|lock|mutex|async|await|cache|commit|"
    r"rollback|transaction|expire|ttl|batch|limit|queue|thread|spawn|select|where|join|sort|sorted|heap|hash|encrypt|"
    r"verify|token|loss|backward|fit|predict|threshold|yield|with|match|switch)\b", re.I)
# A key someone committed by mistake must not travel any further.
_SECRET = re.compile(
    r"(-----BEGIN|AKIA[0-9A-Z]{12}|gh[pousr]_\w{20}|github_pat_|sk-[\w-]{16}|gsk_\w{16}|xox[abpr]-|AIza[\w-]{30}|"
    r"eyJ[\w-]{10,}\.eyJ|://[^/\s:@'\"]+:[^/\s@'\"{$]+@|"
    r"(?:password|passwd|secret|api_?key|token)\w*['\"]?\s*[:=]\s*['\"][^'\"\s]{12,}['\"])", re.I)


class RepoError(Exception):
    """The repository can't be used; the message is for the person who pasted it."""

    def __init__(self, message: str, *, status: int = 422, retry_after_s: int | None = None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.retry_after_s = retry_after_s


@dataclass(frozen=True)
class Repo:
    owner: str
    name: str
    commit: str
    pieces: list[dict]  # {path, start, end, language, text}

    def saved(self) -> dict:
        """What the session keeps: enough to ask every question without GitHub."""
        return {"owner": self.owner, "name": self.name, "commit": self.commit, "pieces": self.pieces}

    def summary(self) -> dict:
        files = list(dict.fromkeys(p["path"] for p in self.pieces))
        return {"owner": self.owner, "name": self.name, "commit": self.commit, "files": files,
                "languages": list(dict.fromkeys(p["language"] for p in self.pieces))}


def parse_address(address: str) -> tuple[str, str]:
    match = _ADDRESS.match(address.strip())
    name = match["name"].removesuffix(".git") if match else ""
    if not name or name in {".", ".."}:
        raise RepoError("Paste the address of a GitHub repository, like github.com/owner/name.")
    return match["owner"], name


def _extension(path: str) -> str:
    return path.rsplit(".", 1)[-1].lower() if "." in path.rsplit("/", 1)[-1] else ""


def pick_files(entries: Iterable[dict]) -> list[str]:
    """The files most likely to hold decisions, spread over the folders."""
    ranked = []
    for entry in entries:
        path, size = str(entry.get("path", "")), entry.get("size") or 0
        *folders, filename = path.split("/")
        if entry.get("type") != "blob" or entry.get("mode") == "120000" or _extension(path) not in LANGUAGES:
            continue
        if not MIN_FILE_BYTES <= size <= MAX_FILE_BYTES or _SKIPPED_FILES.search(filename):
            continue
        if any(f.startswith(".") or f.lower() in _SKIPPED_DIRS for f in folders):
            continue
        score = min(size, 12_000) / 4_000 + (2 if _TELLING_NAMES.search(filename) else 0) - 0.3 * len(folders)
        ranked.append((score, path))
    ranked.sort(key=lambda r: (-r[0], r[1]))
    chosen, per_folder = [], {}
    for _, path in ranked:
        folder = path.rpartition("/")[0]
        if per_folder.get(folder, 0) < 3:
            per_folder[folder] = per_folder.get(folder, 0) + 1
            chosen.append(path)
    chosen += [path for _, path in ranked if path not in chosen]
    return chosen[:MAX_FILES]


def _width(line: str) -> int:
    expanded = line.expandtabs(4)
    return len(expanded) - len(expanded.lstrip())


def _end_of(lines: list[str], start: int, limit: int) -> int:
    """The line after the definition that begins at `start`: where the
    indentation comes back to its level, not counting brackets and C's
    preprocessor lines and labels."""
    indent = _width(lines[start])
    for i in range(start + 1, limit):
        text = lines[i].strip()
        if not text or _width(lines[i]) > indent or text[0] in ")]{#" or re.fullmatch(r"\w+:", text):
            continue
        return i + 1 if text[0] == "}" else i
    return limit


def find_pieces(path: str, source: str) -> list[dict]:
    """The functions and classes of one file worth asking about, best first."""
    lines = source.splitlines()
    # The length check comes first: someone else's file must not choose how long the patterns run.
    language = LANGUAGES[_extension(path)]

    def begins(line: str) -> bool:
        return bool(_DEFINITION.match(line) or (language in _TYPED_LANGUAGES and _TYPED_DEFINITION.match(line)))
    starts = [i for i, line in enumerate(lines)
              if len(line) <= MAX_LINE_CHARS and not _NOT_DEFINITION.match(line) and begins(line)]
    found = []
    for i in starts:
        block = lines[i:_end_of(lines, i, min(len(lines), i + MAX_LINES))]
        while block and (not block[-1].strip() or block[-1].lstrip().startswith(("@", "#", "//", "/*", "*"))):
            block.pop()  # what follows the body belongs to the next definition
        while len(block) > MIN_LINES and sum(len(x) + 1 for x in block) > MAX_PIECE_CHARS:
            block.pop()
        text = "\n".join(block)
        if len(block) < MIN_LINES or len(text) > MAX_PIECE_CHARS or max(map(len, block)) > MAX_LINE_CHARS or _SECRET.search(text):
            continue
        decisions = len({m.lower() for m in _DECISIONS.findall(text)})
        if decisions < 2:
            continue
        found.append((decisions + min(len(block), 25) / 10, i, {
            "path": path, "start": i + 1, "end": i + len(block), "language": language, "text": text}))
    found.sort(key=lambda f: (-f[0], f[1]))
    chosen: list[dict] = []
    for _, _, piece in found:
        if all(piece["end"] < c["start"] or piece["start"] > c["end"] for c in chosen):
            chosen.append(piece)
        if len(chosen) == MAX_PER_FILE:
            break
    return chosen


class RepoReader:
    def __init__(self, http: httpx2.Client | None = None, clock=time.monotonic):
        self._http = http or httpx2.Client(timeout=TIMEOUT_S, follow_redirects=False, headers={"User-Agent": "interview-coach"})
        self._clock = clock
        self._lock = threading.Lock()
        self._kept: dict[tuple[str, str], tuple[float, Repo]] = {}

    def read(self, address: str) -> Repo:
        owner, name = parse_address(address)
        key = (owner.lower(), name.lower())
        with self._lock:
            kept = self._kept.get(key)
        if kept and self._clock() - kept[0] < KEEP_S:
            return kept[1]
        repo = self._read(owner, name)
        with self._lock:
            self._kept[key] = (self._clock(), repo)
            while len(self._kept) > KEEP_MAX:
                del self._kept[min(self._kept, key=lambda k: self._kept[k][0])]
        return repo

    def _read(self, owner: str, name: str) -> Repo:
        listing = self._listing(owner, name)
        commit = str(listing.get("sha", ""))
        if not re.fullmatch(r"[0-9a-f]{40}", commit):
            raise RepoError("GitHub didn't say which version of the repository this is. Try again.", status=502)
        paths = pick_files(listing.get("tree") or [])
        with ThreadPoolExecutor(max_workers=4, thread_name_prefix="repo-file") as pool:
            sources = list(pool.map(lambda path: self._file(owner, name, commit, path), paths))
        by_file = [find_pieces(path, source) for path, source in zip(paths, sources, strict=True) if source]
        # The best piece of every file first, then the second best.
        pieces = [found[n] for n in range(MAX_PER_FILE) for found in by_file if len(found) > n][:MAX_PIECES]
        if not pieces:
            raise RepoError("There isn't enough code in this repository to ask about. It needs source files with a few "
                            "real functions; notebooks, tests and generated files aren't read.")
        logger.info("repo_read", files=len(paths), pieces=len(pieces))
        return Repo(owner, name, commit, pieces)

    def _get(self, url: str, limit: int, headers: dict | None = None) -> tuple[int, dict, bytes]:
        try:
            with self._http.stream("GET", url, headers=headers or {}) as response:
                body = bytearray()
                for chunk in response.iter_bytes():
                    body += chunk
                    if len(body) > limit:
                        raise RepoError("This repository is too large to read.")
                return response.status_code, response.headers, bytes(body)
        except httpx2.HTTPError as exc:
            logger.warning("github_unreachable", error_type=type(exc).__name__)
            raise RepoError("GitHub didn't answer. Try again in a moment.", status=503, retry_after_s=30) from exc

    def _listing(self, owner: str, name: str) -> dict:
        headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2026-03-10"}
        token = os.getenv("GITHUB_TOKEN", "").strip()  # optional: raises the hourly limit
        if token:
            headers["Authorization"] = f"Bearer {token}"
        status, got, body = self._get(f"{API}/repos/{owner}/{name}/git/trees/HEAD?recursive=1", MAX_LISTING_BYTES, headers)
        if status == 200:
            try:
                return httpx2.Response(200, content=body).json()
            except ValueError as exc:
                raise RepoError("GitHub's answer couldn't be read. Try again.", status=502) from exc
        if status in (403, 429) and (got.get("x-ratelimit-remaining") == "0" or got.get("retry-after") or status == 429):
            wait = self._wait_s(got)
            logger.warning("github_limit_reached", wait_s=wait)
            raise RepoError(f"GitHub is limiting how many repositories we can open. Try again in {max(1, round(wait / 60))} min.",
                            status=503, retry_after_s=wait)
        if status in (301, 302, 307, 308):
            raise RepoError("This repository has moved. Open it on GitHub and paste its current address.")
        if status == 409:
            raise RepoError("This repository is empty.")
        if status in (403, 404, 451):
            raise RepoError("We can't open this repository. Check the address, and that it is public.", status=404)
        logger.warning("github_listing_failed", status=status)
        raise RepoError("GitHub couldn't open this repository right now. Try again in a moment.", status=503, retry_after_s=30)

    @staticmethod
    def _wait_s(headers) -> int:
        for name, base in (("retry-after", 0.0), ("x-ratelimit-reset", time.time())):
            try:
                return min(3600, max(60, round(float(headers.get(name, "")) - base)))
            except ValueError:
                continue
        return 60

    def _file(self, owner: str, name: str, commit: str, path: str) -> str:
        """One file's text; empty if it can't be had, since the others still can."""
        try:
            status, _, body = self._get(f"{RAW}/{owner}/{name}/{commit}/{quote(path)}", MAX_FILE_BYTES * 2)
            return body.decode("utf-8") if status == 200 else ""
        except (RepoError, UnicodeDecodeError):
            return ""
