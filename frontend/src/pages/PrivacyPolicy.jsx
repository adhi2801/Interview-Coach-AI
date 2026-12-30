// Rendered with the shared LegalPage (components/app/LegalPage).
import React from "react";
import LegalPage from "../components/app/LegalPage";

// Every sentence here describes what the code does today. If the code
// changes (what is stored, who receives it, what deletion clears), change this.
const POLICY_SECTIONS = [
  {
    title: "What's collected",
    body: "Your name and email when you sign up, your interview and drill answers, your code submissions, and the scores, ratings and coaching notes that come out of them. If you answer by voice, our server passes the recording to Cloudflare, which turns it into text. We never save the recording. The text is kept with your session. If you ask to be interviewed on your own code, we read a few files from the public GitHub repository you name and keep the parts the questions are about with that session.",
  },
  {
    title: "How it's used",
    body: "Only to run the app: asking and scoring questions, tracking your progress, and letting you replay a session. We don't sell it, share it with advertisers, or train models on it.",
  },
  {
    title: "Who else receives it",
    body: "Interview and drill answers and code, including the parts of your repository we ask about, go to Cloudflare, which runs the AI models, to write questions, scores, hints and reviews. Cloudflare says it does not train models on them. Python examples run in your own browser when it can. Python you submit runs on our own server, in a sandbox. Code in other languages, and Python that needs something the sandbox lacks, such as threads, goes to Judge0, which runs it. Password-reset emails are sent through an email provider. When error monitoring is switched on, crash reports go to Sentry with sensitive fields masked.",
  },
  {
    title: "Your control",
    body: "In Settings you can download everything stored about you as one file, or delete your account. Deleting removes your profile, sessions, answers, drills, replays and code submissions, and clears your usage counters. If you had recent failed log-ins, their count stays for up to a day under a scrambled form of your email. Guest accounts are deleted after 7 days unless you add an email.",
  },
];

export default function PrivacyPolicy({ onGoBack }) {
  return (
    <LegalPage
      title="What happens with your data."
      intro="InterviewCoach AI is a personal portfolio project built to demonstrate full-stack engineering, not a commercial product. This policy describes plainly what happens with your data."
      sections={POLICY_SECTIONS}
      meta="Last updated: December 2026"
      copyTitle="InterviewCoach AI — Privacy Policy"
      onGoBack={onGoBack}
    />
  );
}
