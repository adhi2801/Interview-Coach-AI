import { useSyncExternalStore } from "react";
import { isWaking, onWaking } from "../../lib/wake";

// Shown only while the server wakes up (lib/wake.js).
export default function WakingNotice() {
  const waking = useSyncExternalStore(onWaking, isWaking, () => false);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-[90] flex justify-center px-4">
      {waking && (
        <p className="flex max-w-[34rem] items-center gap-3 rounded-2xl bg-white px-5 py-3.5 text-[16px] font-medium leading-snug text-[#1b1938] shadow-2xl">
          <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#1b1938]/25 border-t-[#1b1938]" />
          The server was asleep and is waking up. This takes about a minute, only on the first visit.
        </p>
      )}
    </div>
  );
}
