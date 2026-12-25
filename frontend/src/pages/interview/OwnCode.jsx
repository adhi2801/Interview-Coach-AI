// Setup's choice of what the questions are about: the usual topics, or the
// candidate's own repository. Looking at a repository reads it on the server
// and shows which files the questions would come from; no AI is involved yet.

export const EMPTY_REPO = { address: "", state: "idle", data: null, error: "" };

export function RepoField({ repo, onAddress, onLook, inputRef }) {
  return (
    <div className="mt-3">
      <label htmlFor="repo-address" className="text-[15px] text-[#cdc9ec]">Public GitHub repository</label>
      <div className="mt-1 flex flex-col gap-2 sm:flex-row">
        <input id="repo-address" ref={inputRef} value={repo.address} onChange={(e) => onAddress(e.target.value)} maxLength={300}
          placeholder="github.com/you/project" autoComplete="off" autoCapitalize="none" spellCheck={false} inputMode="url"
          aria-invalid={repo.state === "error" || undefined} aria-describedby="repo-status"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onLook(); } }}
          className="min-w-0 flex-1 rounded-lg border border-white/30 bg-[#120d31] px-4 py-3 text-[17px] text-white placeholder:text-[#a49fd0]" />
        <button type="button" onClick={onLook} disabled={!repo.address.trim() || repo.state === "loading"}
          className="shrink-0 rounded-lg bg-white/15 px-5 py-3 text-[16px] font-semibold text-white transition-colors hover:bg-white/25 disabled:opacity-50">
          {repo.state === "loading" ? "Reading…" : "Read the code"}
        </button>
      </div>
      <p id="repo-status" aria-live="polite" className={`mt-2 max-w-[60ch] text-[15px] ${repo.state === "error" ? "text-[#ffb3a1]" : "text-[#cdc9ec]"}`}>
        {repo.state === "error" ? repo.error
          : repo.state === "done" ? `Read ${repo.data.files.length} ${repo.data.files.length === 1 ? "file" : "files"} from ${repo.data.owner}/${repo.data.name}.`
            : "We read a few source files and never run them. The parts we ask about are kept with your session and sent to the AI that writes the questions."}
      </p>
    </div>
  );
}

export function RepoBrief({ data }) {
  return (
    <div className="mt-7 text-[16px] leading-snug">
      <h3 className="text-[15px] text-[#55537a]">Questions come from your code</h3>
      <p className="mt-0.5 break-words font-semibold">{data.owner}/{data.name}</p>
      <ul className="mt-3 space-y-1 font-mono text-[14px]">
        {data.files.map((f) => <li key={f} className="break-all">{f}</li>)}
      </ul>
      <p className="mt-3 text-[15px] text-[#55537a]">{data.languages.join(", ")}, as of commit {data.commit.slice(0, 7)}.</p>
    </div>
  );
}
