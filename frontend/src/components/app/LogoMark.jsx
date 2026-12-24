// frontend/src/components/app/LogoMark.jsx
//
// The mark: a speech bubble (the interview) with the grader's red-pen tick
// through its corner (the marking). Two ideas, one shape; reads at 16 px.

import React from "react";

export default function LogoMark({ size = 28, className }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6 4.5h20A3.5 3.5 0 0 1 29.5 8v12A3.5 3.5 0 0 1 26 23.5H13.2l-6.1 4.6A.75.75 0 0 1 6 27.5v-4H6A3.5 3.5 0 0 1 2.5 20V8A3.5 3.5 0 0 1 6 4.5Z"
        fill="#F5F5F7"
      />
      <path d="M9.5 14.2l3.6 3.6 9.6-9.8" stroke="#FF6A4D" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
