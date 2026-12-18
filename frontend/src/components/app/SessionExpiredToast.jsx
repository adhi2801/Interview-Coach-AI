// frontend/src/components/app/SessionExpiredToast.jsx
//
// "Your session expired" notice, loaded only when a session actually expires.

import React from "react";
import { MotionConfig, motion } from "motion/react";
import { AlertTriangle } from "lucide-react";

export default function SessionExpiredToast({ onDismiss }) {
  return (
    <MotionConfig reducedMotion="user">
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-9999 flex items-center gap-3 bg-[#0A0A0C]/95 backdrop-blur-2xl border border-amber-500/25 rounded-xl px-4 py-3 shadow-[0_20px_50px_rgba(0,0,0,0.8)]"
          >
            <AlertTriangle size={15} className="text-amber-400 shrink-0" />
            <span className="text-xs font-semibold text-slate-200">Your session expired. Please log in again.</span>
            <button
              onClick={onDismiss}
              className="text-[11px] font-semibold text-slate-400 hover:text-white transition-colors"
              aria-label="Dismiss"
            >
              Dismiss
            </button>
          </motion.div>
    </MotionConfig>
  );
}
