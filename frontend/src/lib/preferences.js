// Account preferences (stored on the server) that change how the app
// behaves, read wherever they apply. Fetched once per signed-in account and
// shared; Settings updates the cache so changes apply without a reload.

import { useEffect, useState } from "react";
import api, { hasSession, loadSavedUser } from "./api";
import { readSetting, writeSetting } from "./storage";

export const PREFERENCE_DEFAULTS = {
  live_coaching_telemetry: true, // show filler words and pace while answering
  high_contrast_editor: false,   // Monaco's high-contrast theme in the coding room
};

let cache = null;
let cacheAccount = null;
let inflight = null;
const listeners = new Set();

function publish(next) {
  cache = next;
  listeners.forEach((fn) => fn(next));
}

export function loadPreferences() {
  const account = hasSession() ? loadSavedUser()?.id ?? null : null;
  if (cache && cacheAccount === account) return Promise.resolve(cache);
  if (inflight && cacheAccount === account) return inflight;
  cacheAccount = account;
  inflight = (account !== null ? api.get("/user/profile-summary") : Promise.reject(new Error("signed out")))
    .then((res) => ({ ...PREFERENCE_DEFAULTS, ...(res.data?.preferences || {}) }))
    .catch(() => ({ ...PREFERENCE_DEFAULTS }))
    .then((prefs) => { inflight = null; publish(prefs); return prefs; });
  return inflight;
}

export function updatePreferenceCache(key, value) {
  publish({ ...(cache || PREFERENCE_DEFAULTS), [key]: value });
}

// Applies at once, then saves. If saving fails it still holds for this visit.
export function savePreference(key, value) {
  updatePreferenceCache(key, value);
  api.patch("/user/preferences", { key, value }).catch(() => { /* asked again next visit */ });
}

// `loaded` is false until this account's saved preferences are known, so a page
// can hold back a preference-dependent panel instead of flashing the default.
export function usePreferences() {
  const [prefs, setPrefs] = useState(cache);
  useEffect(() => {
    listeners.add(setPrefs);
    loadPreferences().then(setPrefs);
    return () => { listeners.delete(setPrefs); };
  }, []);
  return { ...(prefs || PREFERENCE_DEFAULTS), loaded: prefs !== null };
}

// The chosen microphone belongs to this device, not the account.
const MIC_KEY = "ic_mic_device";
export const readMicDevice = () => readSetting(MIC_KEY, "");
export const writeMicDevice = (id) => writeSetting(MIC_KEY, id || null);
