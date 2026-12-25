// The debrief rendered with the same grader output the e2e fixtures use:
// it ends on the strongest dimension and one next step, keeps every control,
// and draws pen marks only when real annotations are passed.

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Debrief from "./Debrief";
import MarkedScript from "./MarkedScript";

const SCORES = {
  score_technical: 7, score_communication: 8, score_problem_solving: 7, score_cultural_fit: 7, score_confidence: 8,
  technical_feedback: "Solid.", communication_feedback: "Clear.", problem_solving_feedback: "Good.",
  overall_summary: "A solid answer.", manipulation_attempt: false,
};

function setup(overrides = {}) {
  const props = {
    personaMeta: { label: "Standard" }, questionNum: 1, isLastNode: false, scores: SCORES, gaps: [],
    gapAnalysisUnavailable: false, peer: { percentile: null, total_attempts: 0 }, newElo: 1212, currentElo: 1200,
    company: { name: "Google" }, question: "Design a rate limiter.", eloBand: { label: "L4 Band", low: 1050, high: 1199 },
    answer: "A token bucket per key in Redis.", liveCoaching: null, currentAnswerId: 99, feedbackRating: null,
    nextFollowsUp: true, onRateFeedback: vi.fn(), onOpenStudyPlan: vi.fn(), onRetry: vi.fn(), onNext: vi.fn(), onFinish: vi.fn(),
    ...overrides,
  };
  render(<Debrief {...props} />);
  return props;
}

afterEach(cleanup);

describe("Debrief", () => {
  it("leads with the verdict, score and rating change against the band", () => {
    setup();
    expect(screen.getByRole("heading", { name: "A strong answer." })).toBeTruthy();
    expect(screen.getByLabelText("Score 7.4 out of 10")).toBeTruthy();
    expect(screen.getByText("(+12)")).toBeTruthy();
    expect(screen.getByText("Above the L4 Band this role is set at.")).toBeTruthy();
  });

  it("shows no list of points for an answer graded without one", () => {
    setup();
    expect(screen.queryByText("What a strong answer does")).toBeNull();
  });

  it("says an unscored answer wasn't scored, never 0.0", () => {
    setup({ scores: null });
    expect(screen.getByRole("heading", { name: "This answer wasn't scored." })).toBeTruthy();
    expect(screen.getByLabelText("Not scored")).toBeTruthy();
    expect(screen.queryByText("0.0")).toBeNull();
  });

  it("ends on the strongest dimension and exactly one next step", () => {
    const props = setup();
    const end = screen.getByRole("region", { name: "Where to go from here" });
    expect(within(end).getByText("Where you were strongest")).toBeTruthy();
    expect(within(end).getByText(/Communication,/)).toBeTruthy();
    expect(within(end).getByText("“Clear.”")).toBeTruthy();
    expect(within(end).getByText("Level with Confidence.")).toBeTruthy();
    expect(within(end).getByText("Question 2 of 5 follows up on this answer.")).toBeTruthy();

    // One primary action; retry and end stay available.
    fireEvent.click(screen.getByRole("button", { name: /^Next question/ }));
    expect(props.onNext).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /Retry this question/ }));
    expect(props.onRetry).toHaveBeenCalledOnce();
    fireEvent.click(screen.getAllByRole("button", { name: "End session" })[0]);
    expect(props.onFinish).toHaveBeenCalledOnce();
  });

  it("finishes instead of advancing on the last question", () => {
    const props = setup({ isLastNode: true, questionNum: 5 });
    fireEvent.click(screen.getByRole("button", { name: /^Finish session/ }));
    expect(props.onFinish).toHaveBeenCalledOnce();
    expect(props.onNext).not.toHaveBeenCalled();
  });

  it("keeps the feedback rating, study links, and the peer line only when there is one", () => {
    const props = setup({ gaps: [{ gap: "capacity_estimation", prerequisites_to_study_first: [] }], peer: { percentile: 62, total_attempts: 140 } });
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(props.onRateFeedback).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Study plan" }));
    expect(props.onOpenStudyPlan).toHaveBeenCalledWith("capacity_estimation");
    expect(screen.getByText(/of answers at this difficulty \(140 compared\)/)).toBeTruthy();
  });

  it("hides the peer line when there's no percentile, and says when gap analysis failed", () => {
    setup({ gapAnalysisUnavailable: true });
    expect(screen.queryByText(/of answers at this difficulty/)).toBeNull();
    expect(screen.getByText(/Gap detection didn.t return a result/)).toBeTruthy();
  });

  it("explains a zero for a manipulation attempt and praises nothing", () => {
    const zero = Object.fromEntries(Object.entries(SCORES).map(([k, v]) => [k, typeof v === "number" ? 0 : v]));
    setup({ nextFollowsUp: false, scores: { ...zero, manipulation_attempt: true }, peer: { percentile: 50, total_attempts: 10 } });
    expect(screen.getByRole("alert").textContent).toMatch(/every dimension scored zero/);
    expect(screen.queryByText("Where you were strongest")).toBeNull();
    expect(screen.queryByText(/of answers at this difficulty/)).toBeNull();
    expect(screen.getByText(/is a new one, set at your updated rating/)).toBeTruthy();
  });
});

describe("MarkedScript", () => {
  it("shows the question and the answer unmarked when no annotations are given", () => {
    const { container } = render(<MarkedScript question="Design a rate limiter." answer="Token bucket per key." />);
    expect(screen.getByText("Design a rate limiter.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Your answer, full text" }).textContent).toBe("Token bucket per key.");
    expect(container.querySelector("mark")).toBeNull();
    expect(screen.queryByRole("list", { name: "Grader's margin notes" })).toBeNull();
  });

  it("marks real spans and lists the grader's notes when annotations exist", () => {
    const { container } = render(
      <MarkedScript answer="Token bucket per key. We fail open." annotations={[
        { start: 0, end: 12, kind: "good" },
        { start: 22, end: 34, kind: "query", note: "Defend it against a scraper." },
      ]} />,
    );
    expect(container.querySelector(".mark-good").textContent).toContain("Token bucket");
    expect(container.querySelector(".mark-query").textContent).toContain("We fail open");
    const notes = screen.getByRole("list", { name: "Grader's margin notes" });
    expect(notes.textContent).toContain("Defend it against a scraper.");
  });

  it("says plainly when no answer was recorded", () => {
    render(<MarkedScript answer="   " />);
    expect(screen.getByText("No answer was recorded.")).toBeTruthy();
  });
});
