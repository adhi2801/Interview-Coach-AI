// frontend/src/pages/interview/EndEarlyDialog.jsx
//
// Confirmation before leaving an interview mid-question. A native <dialog>:
// the browser keeps focus inside, closes on Esc and returns focus after.
import { useEffect, useRef } from "react";
import "../../styles/desk.css";

export default function EndEarlyDialog({ open, onConfirm, onCancel }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (open && !el.open) {
      el.showModal();
      el.querySelector("[data-stay]").focus();
    } else if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog ref={ref} role="alertdialog" aria-labelledby="abort-title" aria-describedby="abort-desc"
      onCancel={(e) => { e.preventDefault(); onCancel(); }}
      onClick={(e) => { if (e.target === ref.current) onCancel(); }}
      className="desk-dialog on-desk">
      <div className="sheet-face p-7 sm:p-9">
        <h3 id="abort-title" className="font-headline text-[28px] font-extrabold leading-[1.05] tracking-[-0.03em]">End the interview now?</h3>
        <p id="abort-desc" className="mt-3 text-[17px] leading-relaxed text-[#55537a]">The answer you&apos;re writing will be lost. Answers you already submitted stay scored.</p>
        <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
          <button type="button" data-stay onClick={onCancel} className="flex-1 rounded-xl bg-[#1b1938] px-5 py-3.5 text-[16px] font-semibold text-white transition-colors hover:bg-[#2f2b5c]">Keep going</button>
          <button type="button" onClick={onConfirm} className="flex-1 rounded-xl border-2 border-[#cf1f3c] px-5 py-3 text-[16px] font-semibold text-[#b3152f] transition-colors hover:bg-[#cf1f3c] hover:text-white">End interview</button>
        </div>
      </div>
    </dialog>
  );
}
