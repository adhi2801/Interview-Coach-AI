// Rendered with the shared LegalPage (components/app/LegalPage).
import React from "react";
import LegalPage from "../components/app/LegalPage";

const TERMS_SECTIONS = [
  {
    title: "A portfolio project",
    body: "This is a personal demo and portfolio application provided as-is, free of charge, with no uptime or accuracy guarantees. It is not affiliated with, or endorsed by, any company named in it. The company profiles are our own and may not match how those companies interview.",
  },
  {
    title: "Practice feedback",
    body: "AI-generated scores, ratings, and qualitative feedback are for practice purposes only and do not guarantee real-world interview performance or employment offers.",
  },
  {
    title: "What you are responsible for",
    body: "You are responsible for the content of any answers or code submissions you provide, and for keeping your password confidential. Do not submit unlawful, harmful, or proprietary third-party information.",
  },
  {
    title: "Changes and availability",
    body: "This application may be updated, modified, or taken offline at any time without prior notice as part of active development.",
  },
];

export default function TermsOfService({ onGoBack }) {
  return (
    <LegalPage
      title="The terms, in plain words."
      intro="A free practice tool, provided as-is. Here is what that means for you."
      sections={TERMS_SECTIONS}
      meta="Terms version 1.0 · Last updated: December 2026"
      copyTitle="InterviewCoach AI — Terms of Service"
      onGoBack={onGoBack}
    />
  );
}
