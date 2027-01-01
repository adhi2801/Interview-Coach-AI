import api, { postOnce } from "../lib/api";
import React, { useState, useEffect, useRef } from "react";
import StudyPlan from "./StudyPlan";
import { AnimatePresence } from "motion/react";
import { COMPANIES } from "../constants/companies";
import { ASKS_PER_QUESTION, TOTAL_NODES, computeTimeLimit, getPersonaMeta } from "./interview/constants";
import { useCoachingSocket } from "./interview/useCoachingSocket";
import { useRecorder } from "./interview/useRecorder";
import { savePreference, usePreferences } from "../lib/preferences";
import QuestionPane from "./interview/QuestionPane";
import TelemetryPane from "./interview/TelemetryPane";
import Debrief from "./interview/Debrief";
import "../styles/desk.css";
import InterviewHeader from "./interview/InterviewHeader";
import { clearRoom, loadRoom, saveRoom, useKept } from "./interview/roomState";
import AnswerCanvas from "./interview/AnswerCanvas";
import EndEarlyDialog from "./interview/EndEarlyDialog";

export default function InterviewRoom({ sessionData, onFinish, onEloUpdate }) {
  // After a refresh, everything below starts from where it was.
  const [kept] = useState(() => loadRoom(sessionData?.session_id));
  const [question, setQuestion] = useKept(kept, "question", sessionData?.question || "");
  const [category, setCategory] = useKept(kept, "category", sessionData?.category || "");
  const [scenario, setScenario] = useKept(kept, "scenario", sessionData?.scenario || "");
  const [constraints, setConstraints] = useKept(kept, "constraints", sessionData?.constraints || []);
  const [ask, setAsk] = useKept(kept, "ask", sessionData?.ask || "");
  const [code, setCode] = useKept(kept, "code", sessionData?.code || null);
  const [persona] = useState(sessionData?.persona || "standard");
  const [answer, setAnswer] = useKept(kept, "answer", "");
  const [scores, setScores] = useKept(kept, "scores", null);
  const [gaps, setGaps] = useKept(kept, "gaps", []);
  const [gapAnalysisUnavailable, setGapAnalysisUnavailable] = useKept(kept, "gapAnalysisUnavailable", false);
  const [peer, setPeer] = useKept(kept, "peer", null);
  const [newElo, setNewElo] = useKept(kept, "newElo", null);
  const [practice, setPractice] = useKept(kept, "practice", false); // another try at a question already answered
  const [firstTry, setFirstTry] = useKept(kept, "firstTry", null); // that question's first scores
  const [exchanges, setExchanges] = useKept(kept, "exchanges", []); // asked of the interviewer about this question
  const [asksLeft, setAsksLeft] = useKept(kept, "asksLeft", ASKS_PER_QUESTION);
  const [currentElo, setCurrentElo] = useKept(kept, "currentElo", sessionData?.elo || 1200);
  const [difficulty, setDifficulty] = useKept(kept, "difficulty", sessionData?.difficulty || 4);
  const [loading, setLoading] = useState(Boolean(kept?.pending));
  // Chosen on the review before the answer was saved: done as soon as it is.
  const [whenSaved, setWhenSaved] = useState(null); // "next" | "retry" | "finish"
  const [scored, setScored] = useState(null); // { overall, summary } once the score is in and the rest is still being worked out
  const [phase, setPhase] = useKept(kept, "phase", "answering");
  const [questionNum, setQuestionNum] = useKept(kept, "questionNum", 1);
  // Bumped by "Retry this node": restarts the countdown for the same question.
  const [attempt, setAttempt] = useState(0);
  const TIME_LIMIT = computeTimeLimit(sessionData?.scenario, sessionData?.constraints, sessionData?.category);
  const [timeLeft, setTimeLeft] = useKept(kept, "timeLeft", TIME_LIMIT);
  const [nextQuestion, setNextQuestion] = useKept(kept, "nextQuestion", "");
  const [nextCategory, setNextCategory] = useKept(kept, "nextCategory", "");
  const [nextScenario, setNextScenario] = useKept(kept, "nextScenario", "");
  const [nextConstraints, setNextConstraints] = useKept(kept, "nextConstraints", []);
  const [nextAsk, setNextAsk] = useKept(kept, "nextAsk", "");
  const [nextCode, setNextCode] = useKept(kept, "nextCode", null);
  const [nextFollowsUp, setNextFollowsUp] = useKept(kept, "nextFollowsUp", false);
  const [mounted, setMounted] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [feedbackRating, setFeedbackRating] = useKept(kept, "feedbackRating", null);
  const [currentAnswerId, setCurrentAnswerId] = useKept(kept, "currentAnswerId", null);
  const [studyPlanTopic, setStudyPlanTopic] = useState(null);
  const [scoringError, setScoringError] = useState("");
  const [eloBand, setEloBand] = useState(null);
  const [showAbortConfirm, setShowAbortConfirm] = useState(false);
  // Stops the scoring poll loop from setting state after the candidate
  // navigates away mid-scoring.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  // The answer being scored: what was sent and the key it was sent under, so
  // a refresh picks up the same submission and never makes a second one.
  const pendingRef = useRef(kept?.pending || null);
  const finishedRef = useRef(false);
  const debounceRef = useRef(null);
  const timerRef = useRef(null);
  const autoSubmittedRef = useRef(false);

  const isBehavioral = category?.toLowerCase().includes("behavioral") || category?.toLowerCase().includes("leadership");
  const personaMeta = getPersonaMeta(persona);
  const isLastNode = questionNum >= TOTAL_NODES;

  useEffect(() => {
    setTimeout(() => setMounted(true), 100);
  }, []);

  // The newest handlers and state, for listeners and timers that are set up
  // once but must never act on a stale render. Declared before the effects
  // that read it, so it is refreshed first on every commit.
  const latest = useRef({});
  useEffect(() => {
    if (!finishedRef.current) {
      saveRoom(sessionData?.session_id, {
        question, category, scenario, constraints, ask, code, answer, scores, gaps, gapAnalysisUnavailable,
        peer, newElo, practice, firstTry, exchanges, asksLeft, currentElo, difficulty, phase, questionNum,
        nextQuestion, nextCategory, nextScenario, nextConstraints, nextAsk, nextCode, nextFollowsUp, feedbackRating, currentAnswerId,
        timeLeft, pending: pendingRef.current,
      });
    }
    latest.current = { question, phase, isLastNode, loading, timeLeft, handleFinish, goNextQuestion, retryNode, submitAnswer, sendAnswer, choose };
  });

  useEffect(() => {
    if (!whenSaved || loading) return;
    setWhenSaved(null);
    if (latest.current.phase === "results") latest.current.choose(whenSaved);
  }, [whenSaved, loading]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const { phase, loading, timeLeft, submitAnswer, choose } = latest.current;
      if (!((e.metaKey || e.ctrlKey) && e.key === 'Enter')) return;
      // Ctrl/Cmd+Enter: submit while answering (the ↵ hint on the Submit
      // button promised this), advance on the results screen.
      if (phase === 'answering' && !loading && timeLeft > 0) {
        e.preventDefault();
        submitAnswer();
      } else if (phase === 'results') {
        e.preventDefault();
        choose("next");
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const prefs = usePreferences();
  const coach = useCoachingSocket(sessionData?.session_id, {
    onTranscription: (text) => setAnswer((prev) => (prev + " " + text).trim()),
  });
  const { coaching: liveCoaching, connected: wsConnected, intervention } = coach;
  const recorder = useRecorder({ onRecording: coach.sendAudio });
  const { isRecording, finishing, waveLevels, start: startRecording, stop: stopRecording, error: micError } = recorder;
  const hearing = finishing || coach.hearing;
  // Submit pressed (or time ran out) before a recording became text.
  const [sendingSoon, setSendingSoon] = useState(null);
  useEffect(() => {
    if (!sendingSoon || isRecording || hearing) return;
    setSendingSoon(null);
    // Its words are missing: let them see that and try again, if there is time.
    if (coach.voiceError && !sendingSoon.timeIsUp) return;
    latest.current.submitAnswer(sendingSoon.timeIsUp);
  }, [sendingSoon, isRecording, hearing, coach.voiceError]);

  useEffect(() => {
    clearInterval(timerRef.current);
    // Refreshed while scoring or on the results: that clock has stopped.
    if (latest.current.phase !== "answering" || latest.current.loading) return;
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => (t <= 1 ? 0 : t - 1));
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [questionNum, attempt, setTimeLeft]);

  useEffect(() => {
    autoSubmittedRef.current = false;
  }, [questionNum, attempt]);

  useEffect(() => {
    api.get(`/roles/elo-bands`).then(res => {
      const band = res.data?.[sessionData?.role];
      if (band) setEloBand(band);
    }).catch(() => setEloBand(null));
  }, [sessionData?.role]);

  useEffect(() => {
    if (timeLeft === 0 && !autoSubmittedRef.current && !latest.current.loading) {
      autoSubmittedRef.current = true;
      latest.current.submitAnswer(true);
    }
  }, [timeLeft]);

  // Escape closes the abort dialog.
  useEffect(() => {
    if (!showAbortConfirm) return;
    const onKey = (e) => { if (e.key === "Escape") setShowAbortConfirm(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showAbortConfirm]);

  function handleAnswerChange(text) {
    setAnswer(text);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (text.trim()) coach.sendTyped(text);
    }, 800);
  }

  async function submitAnswer(isTimeExpired = false) {
    if (isRecording || hearing) {
      if (isRecording) stopRecording();
      setSendingSoon((now) => ({ timeIsUp: isTimeExpired || Boolean(now?.timeIsUp) }));
      return;
    }
    const finalAnswer = answer.trim() ? answer : "[No answer submitted before time expired]";
    if (!finalAnswer && !isTimeExpired) return;

    setLoading(true);
    setScored(null);
    setScoringError("");
    clearInterval(timerRef.current);
    await sendAnswer({
      key: crypto.randomUUID(),
      body: {
          session_id: sessionData.session_id,
          question,
          answer: finalAnswer,
          difficulty,
          elo: currentElo,
          company: sessionData?.company || sessionData?.company_profile?.name?.toLowerCase(),
          role: sessionData?.role,
          category,
          persona,
      },
    });
  }

  async function sendAnswer(pending) {
    pendingRef.current = pending;
    try {
      if (!pending.jobId) {
        const res = await postOnce(`/answer/submit`, pending.body, { timeout: 15000, key: pending.key });
        pendingRef.current = { ...pending, jobId: res.data.job_id };
      }
      if (mountedRef.current) saveRoom(sessionData.session_id, { ...loadRoom(sessionData.session_id), pending: pendingRef.current });
      await pollForResult(pendingRef.current.jobId);
    } catch (err) {
      // Real reason from the server (rate limit, daily budget, session
      // ended, validation) or a clear network message from lib/api.
      scoringFailed(err.message);
    }
  }

  function scoringFailed(message) {
    pendingRef.current = null;
    setWhenSaved(null);
    setScoringError(message);
    setLoading(false);
    // Nothing was saved, so a review already on screen goes back to the answer.
    if (latest.current.phase === "results") { setScores(null); setPhase("answering"); }
  }

  // Refreshed while the answer was being scored: wait for that same score.
  const resumedRef = useRef(false);
  useEffect(() => {
    if (resumedRef.current || !pendingRef.current) return;
    resumedRef.current = true;
    latest.current.sendAnswer(pendingRef.current);
  }, []);

  async function handleFinish() {
    if (isRecording) stopRecording();
    try {
      await api.post(`/replay/${sessionData.session_id}/end`, {}, { timeout: 5000 });
    } catch (err) {
      console.error("Failed to close out replay:", err);
    }
    finishedRef.current = true;
    clearRoom();
    onFinish();
  }
  async function pollForResult(jobId) {
    // Scoring chains several model calls (score, gap analysis, topic
    // tagging, next question) and can legitimately take over a minute.
    // The server times a job out at 3 minutes and reports "failed", so the
    // client just needs to outlast that; it backs off from 1s to 3s so a
    // long job doesn't hammer the API. A few transient network errors
    // mid-poll are retried rather than abandoning the answer.
    const deadline = Date.now() + 200000;
    let attempts = 0;
    let networkErrors = 0;

    let reviewed = false;
    const showReview = (data) => {
      reviewed = true;
      setScores(data.scores);
      setGaps(data.gaps || []);
      setGapAnalysisUnavailable(data.gap_analysis_unavailable || false);
      setPeer(data.peer_comparison);
      setPractice(data.attempt > 1);
      if (!(data.attempt > 1)) setFirstTry(data.scores);
      setNewElo(null);
      setCurrentAnswerId(null);
      setFeedbackRating(null);
      setPhase("results");
    };

    const poll = async () => {
      if (!mountedRef.current) return;
      attempts++;
      const nextDelay = Math.min(1000 + attempts * 100, 3000);
      try {
        const res = await api.get(`/answer/status/${jobId}`, { timeout: 10000 });
        networkErrors = 0;
        if (!mountedRef.current) return;

        if (res.data.status === "done") {
          pendingRef.current = null;
          if (!reviewed) showReview(res.data);
          else setScores(res.data.scores); // now with the marks, if they came late
          setNewElo(res.data.new_elo);
          setNextQuestion(res.data.next_question || "");
          setNextCategory(res.data.next_category || "");
          setNextScenario(res.data.next_scenario || "");
          setNextConstraints(res.data.next_constraints || []);
          setNextAsk(res.data.next_ask || "");
          setNextCode(res.data.next_code || null);
          setNextFollowsUp(res.data.next_follows_up === true);
          setCurrentAnswerId(res.data.answer_id);
          if (res.data.new_elo) onEloUpdate?.(res.data.new_elo);
          setLoading(false);
          return;
        }

        if (res.data.status === "failed") {
          // Some failures (the app's daily AI budget) can't be fixed by retrying.
          scoringFailed(res.data.retryable === false
            ? res.data.error
            : `${res.data.error || "Scoring failed"}. Please try submitting again.`);
          return;
        }

        if (res.data.stage === "reviewed") {
          if (!reviewed) showReview(res.data);
          else if (res.data.scores.marks) setScores(res.data.scores);
        }
        setScored(res.data.stage === "scored" ? { overall: res.data.overall_score, summary: res.data.summary || "" } : null);
        if (Date.now() < deadline) {
          setTimeout(poll, nextDelay);
        } else {
          scoringFailed("Scoring is taking longer than expected. Please try submitting again.");
        }
      } catch (err) {
        if (!mountedRef.current) return;
        networkErrors++;
        if (!err.status && networkErrors <= 3 && Date.now() < deadline) {
          setTimeout(poll, nextDelay * 2);
          return;
        }
        scoringFailed(err.message || "Something went wrong while scoring your answer.");
      }
    };
    poll();
  }

  async function askInterviewer(asked) {
    const about = question;
    const { data } = await postOnce(`/question/clarify`, { session_id: sessionData.session_id, question: about, asked }, { timeout: 20000 });
    if (!mountedRef.current || latest.current.question !== about) return;
    setExchanges((prev) => [...prev, { asked, reply: data.reply }]);
    setAsksLeft(data.left);
  }

  async function rateFeedback(helpful) {
    setFeedbackRating(helpful);
    try {
      await api.post(`/feedback/rate`, { answer_id: currentAnswerId, helpful });
    } catch (err) { console.error(err); }
  }

  function choose(what) {
    if (loading) { setWhenSaved(what); return; }
    if (what === "retry") retryNode();
    else if (what === "finish" || isLastNode) handleFinish();
    else goNextQuestion();
  }

  function goNextQuestion() {
    if (isLastNode) { handleFinish(); return; } // hard stop — never silently advance past the 5th node
    setShowHint(false);
    if (newElo) setCurrentElo(Math.round(newElo));
    if (nextQuestion) setQuestion(nextQuestion);
    if (nextCategory) setCategory(nextCategory);
    setScenario(nextScenario);
    setConstraints(nextConstraints);
    setAsk(nextAsk);
    setCode(nextCode);
    setTimeLeft(computeTimeLimit(nextScenario, nextConstraints, nextCategory || category));
    setExchanges([]);
    setAsksLeft(ASKS_PER_QUESTION);
    setAnswer("");
    setScores(null);
    setGaps([]);
    setGapAnalysisUnavailable(false);
    setPeer(null);
    coach.reset(); // pace and fillers are measured per answer
    setNewElo(null);
    setPhase("answering");
    setQuestionNum((n) => n + 1);
    setDifficulty(Math.min(10, Math.max(1, Math.round((currentElo - 800) / 100))));
  }

  // "Retry this node": same question, fresh answer, fresh clock and coach.
  function retryNode() {
    setAnswer("");
    setScores(null);
    setGaps([]);
    setGapAnalysisUnavailable(false);
    setPeer(null);
    setNewElo(null);
    setScoringError("");
    coach.reset();
    setPhase("answering");
    setTimeLeft(computeTimeLimit(scenario, constraints, category));
    setAttempt((n) => n + 1);
  }

  const company = sessionData?.company_profile;
  const companyMeta = COMPANIES.find(c => c.id === (sessionData?.company || "").toLowerCase());


  // Persona-driven CSS custom properties applied to the room shell.
  // Everything downstream (dots, borders, timer color, ask-card accent)
  // reads these vars instead of hardcoded colors.
  const personaStyleVars = {
    "--accent": personaMeta.accentHex,
    "--accent-rgb": personaMeta.accentRgb,
  };

  return (
    <div
      className="desk relative flex h-dvh w-full flex-col overflow-hidden font-sans text-white selection:bg-[#5a3fd6]/40"
      style={personaStyleVars}
    >

      <style>{`
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes evalPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .55; transform: scale(1.3); } }
        @keyframes dockShim { 0% { transform: translateX(-120%) rotate(25deg); } 100% { transform: translateX(260%) rotate(25deg); } }
      `}</style>

      {/* The room takes on the interviewer's colour: one soft light behind the
          sheet. A static gradient, so it costs nothing while you type. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-700"
        style={{ background: "radial-gradient(56rem 34rem at 92% 0%, rgba(var(--accent-rgb), 0.2), transparent 70%)" }} />

      <InterviewHeader
        company={company} companyMeta={companyMeta} role={sessionData?.role} personaMeta={personaMeta} phase={phase}
        timeLeft={timeLeft} questionNum={questionNum}
        onEndEarly={() => setShowAbortConfirm(true)}
      />

      {/* MAIN WORKSPACE SHELL */}
      <main className="flex-1 w-full flex flex-col overflow-hidden relative z-10 min-h-0">

        {phase === "answering" ? (
          /* ====================================================================
             ACT 1: THE INTERROGATION CHAMBER — persona-reactive, mobile-stacked
             ==================================================================== */
          <div
            className="mx-auto flex h-full w-full max-w-[1400px] flex-col gap-8 overflow-y-auto px-4 pb-8 pt-6 transition-opacity duration-500 sm:px-6 md:px-10 lg:flex-row lg:gap-12 lg:overflow-hidden lg:pt-8"
            style={{ opacity: mounted ? 1 : 0 }}
          >

            <div className="flex min-w-0 flex-none flex-col gap-7 lg:-mx-4 lg:-mb-8 lg:min-h-0 lg:flex-1 lg:scroll-pb-28 lg:overflow-y-auto lg:px-4 lg:pb-8">
            <QuestionPane
              question={question} category={category} scenario={scenario}
              constraints={constraints} ask={ask} code={code} personaMeta={personaMeta}
            />

            <AnswerCanvas
              key={questionNum} exchanges={exchanges} asksLeft={asksLeft} onAsk={askInterviewer}
              personaMeta={personaMeta} answer={answer} onAnswerChange={handleAnswerChange} timeUp={timeLeft === 0}
              isBehavioral={isBehavioral} constraints={constraints}
              isRecording={isRecording} waveLevels={waveLevels} onStartRecording={startRecording} onStopRecording={stopRecording} micError={micError || coach.voiceError}
              hearing={hearing} sendingSoon={Boolean(sendingSoon)}
              scoringError={scoringError} onDismissError={() => setScoringError("")}
              showHint={showHint} onToggleHint={() => setShowHint((v) => !v)} loading={loading} scored={scored} onSubmit={() => submitAnswer()}
            />
            </div>

            <TelemetryPane
              liveCoaching={liveCoaching} wsConnected={wsConnected} intervention={intervention}
              showCoaching={prefs.live_coaching_telemetry !== false} coachingKnown={prefs.loaded}
              onShowCoaching={(on) => savePreference("live_coaching_telemetry", on)}
            />
          </div>
        ) : (
          <div className="w-full flex-1 flex flex-col relative overflow-hidden">
            <Debrief
              personaMeta={personaMeta} questionNum={questionNum} isLastNode={isLastNode}
              scores={scores} gaps={gaps} gapAnalysisUnavailable={gapAnalysisUnavailable} peer={peer}
              newElo={newElo} currentElo={currentElo} company={company} answer={answer} question={question} scenario={scenario} ask={ask} eloBand={eloBand}
              saving={loading} chosen={whenSaved}
              annotations={scores?.marks} nextFollowsUp={nextFollowsUp} practice={practice} firstTry={firstTry}
              liveCoaching={liveCoaching} currentAnswerId={currentAnswerId} feedbackRating={feedbackRating}
              onRateFeedback={rateFeedback} onOpenStudyPlan={setStudyPlanTopic}
              onRetry={() => choose("retry")} onNext={() => choose("next")} onFinish={() => choose("finish")}
            />

            {/* Overlay Modals */}
            <AnimatePresence>
            {studyPlanTopic && (
             <StudyPlan inRoom topicName={studyPlanTopic} company={company?.name?.toLowerCase()} onClose={() => setStudyPlanTopic(null)} />
             )}
          </AnimatePresence>

          </div>
        )}
      </main>

      <EndEarlyDialog open={showAbortConfirm} onConfirm={handleFinish} onCancel={() => setShowAbortConfirm(false)} />
    </div>
  );
}
