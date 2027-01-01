// A free server sleeps when nobody has used it for a while and takes about a
// minute to wake. The first request of a visit asks whether it is awake, and
// every request waits for that answer, so nothing times out halfway and the
// page can say what it is waiting for (components/app/WakingNotice.jsx).

const GIVE_UP_MS = 150_000;
const SAY_SO_AFTER_MS = 2500;
const PAUSE_MS = 2000;

const listeners = new Set();
let waking = false;
let asked = null;

function setWaking(now) {
  if (waking === now) return;
  waking = now;
  listeners.forEach((tell) => tell());
}

export const onWaking = (tell) => { listeners.add(tell); return () => listeners.delete(tell); };
export const isWaking = () => waking;

// Any answer of its own counts, also "my database is away": only a sleeping
// server, or the host's page in its place, has none.
async function answers(probe) {
  try {
    return typeof (await probe())?.status === "string";
  } catch {
    return false;
  }
}

/** Resolves once the server answers, or after GIVE_UP_MS: the request itself then says what is wrong. */
export function whenAwake(probe) {
  asked ??= (async () => {
    const started = Date.now();
    const say = setTimeout(() => setWaking(true), SAY_SO_AFTER_MS);
    while (!(await answers(probe)) && Date.now() - started < GIVE_UP_MS) {
      await new Promise((done) => setTimeout(done, PAUSE_MS));
    }
    clearTimeout(say);
    setWaking(false);
  })();
  return asked;
}

export function forgetAwake() { asked = null; }
