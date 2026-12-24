// frontend/src/components/app/SessionExpiredToast.jsx
//
// "Your session expired" notice, loaded only when a session actually expires.
import "../../styles/desk.css";

export default function SessionExpiredToast({ onDismiss }) {
  return (
    <div role="status" className="desk-toast fixed inset-x-4 bottom-6 z-9999 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-4 rounded-xl bg-[#f4f5fb] py-3 pl-5 pr-3 text-[16px] font-medium text-[#1b1938] shadow-[0_24px_60px_-16px_rgb(4_0_30/0.9)]">
      You were signed out because your session ended. Log in to carry on.
      <button type="button" onClick={onDismiss} className="shrink-0 rounded-lg px-3 py-2 text-[15px] font-semibold text-[#4a2fc4] hover:bg-[#5a3fd6]/10">Got it</button>
    </div>
  );
}
