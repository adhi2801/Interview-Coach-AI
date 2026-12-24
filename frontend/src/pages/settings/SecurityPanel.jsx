// Password change and "sign out everywhere". Both revoke every earlier
// login token on the server; a password change keeps this device signed in
// with the fresh token it returns.

import { useState } from "react";
import { Check, Key, LogOut } from "lucide-react";
import api, { saveAuth } from "../../lib/api";

const inputClass =
  "w-full rounded-lg border border-[#1b1938]/35 bg-white px-3 py-2.5 text-[16px] text-[#1b1938] focus:border-[#5a3fd6]";
const labelClass = "mb-1.5 block text-[15px] text-[#55537a]";

export default function SecurityPanel({ Card, onLogout }) {
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [status, setStatus] = useState({ state: "idle", message: "" });
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const mismatch = form.confirm.length > 0 && form.next !== form.confirm;
  const canSubmit = form.current && form.next && form.next === form.confirm && status.state !== "saving";

  async function changePassword(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setStatus({ state: "saving", message: "" });
    try {
      const res = await api.post("/auth/change-password", {
        current_password: form.current, new_password: form.next,
      });
      saveAuth(res.data);
      setForm({ current: "", next: "", confirm: "" });
      setStatus({ state: "saved", message: "Password changed. Other devices have been signed out." });
    } catch (err) {
      setStatus({ state: "error", message: err.message });
    }
  }

  async function signOutEverywhere() {
    setSignOutError("");
    try {
      await api.post("/auth/logout-all");
      onLogout();
    } catch (err) {
      setSignOutError(err.message);
    }
  }

  return (
    <>
      <Card>
        <h3 className="mb-4 flex items-center gap-2 text-[19px] font-semibold text-[#1b1938]">
          <Key size={15} className="text-[#5a3fd6]" aria-hidden="true" /> Change password
        </h3>
        <form onSubmit={changePassword} className="space-y-4 max-w-md" noValidate>
          <div>
            <label htmlFor="current-password" className={labelClass}>Current password</label>
            <input id="current-password" type="password" autoComplete="current-password"
              value={form.current} onChange={update("current")} className={inputClass} />
          </div>
          <div>
            <label htmlFor="new-password" className={labelClass}>New password</label>
            <input id="new-password" type="password" autoComplete="new-password" aria-describedby="new-password-hint"
              value={form.next} onChange={update("next")} className={inputClass} />
            <p id="new-password-hint" className="text-[14px] text-[#55537a] mt-1.5">At least 8 characters.</p>
          </div>
          <div>
            <label htmlFor="confirm-password" className={labelClass}>Confirm new password</label>
            <input id="confirm-password" type="password" autoComplete="new-password"
              aria-invalid={mismatch} aria-describedby={mismatch ? "confirm-password-error" : undefined}
              value={form.confirm} onChange={update("confirm")} className={inputClass} />
            {mismatch && <p id="confirm-password-error" className="text-[14px] text-[#b3202f] mt-1.5">Passwords don't match.</p>}
          </div>

          <div role="status" aria-live="polite">
            {status.state === "error" && <p className="text-[15px] font-semibold text-[#b3202f]">{status.message}</p>}
            {status.state === "saved" && (
              <p className="text-[15px] font-semibold text-[#0a7547] flex items-center gap-1.5">
                <Check size={13} aria-hidden="true" /> {status.message}
              </p>
            )}
          </div>

          <button type="submit" disabled={!canSubmit}
            className="rounded-full bg-[#1b1938] text-white transition-colors hover:bg-[#3a3570] px-5 py-2.5 text-[16px] font-semibold disabled:cursor-not-allowed disabled:opacity-40">
            {status.state === "saving" ? "Changing…" : "Change password"}
          </button>
        </form>
      </Card>

      <Card>
        <h3 className="mb-4 flex items-center gap-2 text-[19px] font-semibold text-[#1b1938]">
          <LogOut size={15} className="text-[#5a3fd6]" aria-hidden="true" /> Other devices
        </h3>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="text-[16px] font-semibold text-[#1b1938] mb-1">Sign out everywhere</p>
            <p className="text-[15px] text-[#55537a]">Ends every login on every device, including this one. Use it if you signed in on a shared computer.</p>
            {signOutError && <p role="alert" className="text-[15px] font-semibold text-[#b3202f] mt-2">{signOutError}</p>}
          </div>
          {confirmingSignOut ? (
            <div className="flex gap-2 shrink-0">
              <button onClick={() => setConfirmingSignOut(false)}
                className="px-4 py-2.5 rounded-full border border-[#1b1938]/35 text-[#55537a] text-[16px] font-semibold hover:bg-[#1b1938]/[0.07]">
                Cancel
              </button>
              <button onClick={signOutEverywhere}
                className="rounded-full px-5 py-2.5 bg-[#5a3fd6] text-white text-[16px] font-semibold hover:bg-[#452db3]">
                Yes, sign out everywhere
              </button>
            </div>
          ) : (
            <button onClick={() => setConfirmingSignOut(true)}
              className="shrink-0 flex items-center gap-2 px-5 py-2.5 rounded-full border border-[#1b1938]/35 text-[#1b1938] text-[16px] font-semibold hover:bg-[#1b1938]/[0.07]">
              <LogOut size={14} aria-hidden="true" /> Sign out everywhere
            </button>
          )}
        </div>
      </Card>
    </>
  );
}
