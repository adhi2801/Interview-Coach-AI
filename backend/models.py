from sqlalchemy import (
    Boolean, Column, Index, Integer, String, Float, DateTime, JSON, Text, ForeignKey, UniqueConstraint, false,
)
from sqlalchemy.orm import declarative_base, relationship
from timeutil import utcnow

Base = declarative_base()


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    email = Column(String, unique=True, nullable=False)
    name = Column(String)
    hashed_password = Column(String, nullable=False)
    elo_rating = Column(Float, default=1200.0)
    created_at = Column(DateTime, default=utcnow)
    # Real per-user settings — sound effects, live coaching telemetry,
    # high-contrast editor. Nullable/defaults to {} for existing users;
    # the frontend applies its own sensible defaults for any key that
    # isn't present yet rather than assuming NULL means "off".
    preferences = Column(JSON, nullable=True)
    # Embedded in every access token; bumping it revokes all tokens issued
    # before (sign out everywhere, password change).
    token_version = Column(Integer, nullable=False, default=0, server_default="0")
    # A guest tries the app without signing up; claiming the account (adding an
    # email and password) keeps everything. Unclaimed guests are deleted after
    # GUEST_TTL (accounts.py).
    is_guest = Column(Boolean, nullable=False, default=False, server_default=false())

    sessions = relationship("InterviewSession", back_populates="user")


class InterviewSession(Base):
    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    company_target = Column(String)
    role = Column(String)
    persona = Column(String, nullable=True)  # "standard" | "hostile" | "socratic" | "exhausted" — set once at session start
    difficulty_level = Column(Integer, default=5)
    # An interview on the candidate's own code: which repository, at which
    # commit, and the pieces of it the questions are about (repo_reader.py).
    repo = Column(JSON(none_as_null=True), nullable=True)
    audio_file_path = Column(String)
    elo_after = Column(Float, nullable=True)  # snapshot of user's ELO after the latest scored answer in this session — powers the Rating History chart with real data instead of always showing the current live ELO
    started_at = Column(DateTime, default=utcnow)
    ended_at = Column(DateTime)

    user = relationship("User", back_populates="sessions")
    answers = relationship("Answer", back_populates="session")


class Answer(Base):
    __tablename__ = "answers"

    id = Column(Integer, primary_key=True)
    session_id = Column(Integer, ForeignKey("sessions.id", ondelete="CASCADE"), index=True)
    question_text = Column(Text)
    answer_text = Column(Text)
    # 2 and up: tried again after seeing the feedback. Practice, so only the
    # first try counts towards the rating, averages and peer comparison.
    attempt = Column(Integer, nullable=False, default=1, server_default="1")
    score_technical = Column(Float)
    score_communication = Column(Float)
    score_problem_solving = Column(Float)
    score_cultural_fit = Column(Float)
    score_confidence = Column(Float)
    topics_covered = Column(JSON)
    gaps_identified = Column(JSON)
    feedback_helpful = Column(Integer, nullable=True)  # 1 = thumbs up, 0 = thumbs down, null = not rated
    timestamp = Column(DateTime, default=utcnow)

    session = relationship("InterviewSession", back_populates="answers")


class Drill(Base):
    """A five-minute drill on one topic (engines/drill.py). Practice: never counted in the rating."""
    __tablename__ = "drills"
    __table_args__ = (Index("ix_drills_user_id_topic", "user_id", "topic"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    topic = Column(String, nullable=False)
    content = Column(JSON, nullable=False)  # situation, ask, checks, strong_answer
    answer = Column(Text, nullable=True)
    result = Column(JSON(none_as_null=True), nullable=True)  # checks with quotes, and what was wrong
    created_at = Column(DateTime, nullable=False, default=utcnow)
    answered_at = Column(DateTime, nullable=True)


class AptitudeTest(Base):
    """One aptitude test or practice set. Separate from the interview rating."""
    __tablename__ = "aptitude_tests"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    mode = Column(String, nullable=False)  # "test" (timed) or "practice"
    sections = Column(JSON, nullable=False)
    length = Column(Integer, nullable=False)
    asked = Column(JSON, nullable=False)  # each question as shown, its key, the choice, how sure, seconds
    current = Column(JSON(none_as_null=True), nullable=True)
    shown_at = Column(DateTime, nullable=False, default=utcnow)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    finished_at = Column(DateTime, nullable=True)


class QuestionStock(Base):
    """An interview question that passed every check, and who it fits. Holds nothing about anyone."""
    __tablename__ = "question_stock"
    __table_args__ = (Index("ix_question_stock_fits", "company", "persona", "family", "skill", "level", "topic"),)

    id = Column(Integer, primary_key=True)
    company = Column(String, nullable=False)
    persona = Column(String, nullable=False)
    family = Column(String, nullable=False)  # question_plan.family_of(role)
    skill = Column(String, nullable=False)
    level = Column(String, nullable=False)
    topic = Column(String, nullable=False, default="")  # what it goes back to after a weak answer, else empty
    question = Column(JSON, nullable=False)
    created_at = Column(DateTime, nullable=False, default=utcnow)


class Topic(Base):
    __tablename__ = "topics"

    id = Column(Integer, primary_key=True)
    name = Column(String, unique=True, nullable=False)
    category = Column(String)
    difficulty_level = Column(Integer, default=5)
    description = Column(Text)


class TopicPrerequisite(Base):
    __tablename__ = "topic_prerequisites"

    id = Column(Integer, primary_key=True)
    topic_id = Column(Integer, ForeignKey("topics.id", ondelete="CASCADE"))
    prerequisite_id = Column(Integer, ForeignKey("topics.id", ondelete="CASCADE"))


class CompanyTopicWeight(Base):
    __tablename__ = "company_topic_weights"

    id = Column(Integer, primary_key=True)
    company = Column(String, nullable=False)
    topic_id = Column(Integer, ForeignKey("topics.id", ondelete="CASCADE"))
    weight = Column(Float, default=1.0)


class ScoringJob(Base):
    __tablename__ = "scoring_jobs"
    __table_args__ = (Index("ix_scoring_jobs_status_created_at", "status", "created_at"),)

    id = Column(Integer, primary_key=True)
    session_id = Column(Integer, ForeignKey("sessions.id", ondelete="CASCADE"))
    status = Column(String, default="processing")  # processing | done | failed
    result = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=utcnow)
    # The queue's part (scoring_queue.py). payload holds the submitted answer
    # and is emptied when the job ends.
    payload = Column(JSON(none_as_null=True), nullable=True)
    attempts = Column(Integer, nullable=False, default=0, server_default="0")
    claim = Column(String(32), nullable=True)
    lease_until = Column(DateTime, nullable=True)


# ADD THESE THREE CLASSES to backend/models.py
# (append after your existing ScoringJob class — same file, same Base)
#
# Why three tables instead of one: a problem has many test cases (one-to-many),
# and a submission needs to reference both the problem AND the user/session
# independently of the interview track's Answer table, since a coding attempt
# has a different shape (code + language + test results, not a text answer + 5 scores).

class CodingProblem(Base):
    __tablename__ = "coding_problems"

    id = Column(Integer, primary_key=True)
    slug = Column(String, unique=True, nullable=False)  # "two_sum", "lru_cache" — used in the URL and by seed scripts
    title = Column(String, nullable=False)
    description = Column(Text, nullable=False)
    starter_code = Column(JSON)  # {"python": "def two_sum(nums, target):\n    pass", "javascript": "..."}
    difficulty = Column(Integer, default=5)  # 1-10, same scale as Topic.difficulty_level for consistency
    topics = Column(JSON)  # ["arrays", "hash_maps"] — reuses your existing topic taxonomy where it overlaps
    companies = Column(JSON)  # ["google", "amazon"] — same pattern as seed_questions.py
    input_format = Column(Text, nullable=True)
    output_format = Column(Text, nullable=True)
    constraints = Column(JSON, nullable=True)
    time_complexity_target = Column(String, nullable=True)
    space_complexity_target = Column(String, nullable=True)
    # The verified Python solution the pack was checked against; shown only
    # to users who have submitted their own (GET /coding/problems/{slug}/solution).
    reference_solution = Column(Text, nullable=True)

    test_cases = relationship("CodingTestCase", back_populates="problem")


class CodingTestCase(Base):
    __tablename__ = "coding_test_cases"

    id = Column(Integer, primary_key=True)
    problem_id = Column(Integer, ForeignKey("coding_problems.id", ondelete="CASCADE"), index=True)
    input_data = Column(Text)  # raw stdin the program will receive
    expected_output = Column(Text)  # raw stdout expected back
    is_hidden = Column(Integer, default=1)  # 0 = visible sample (shown to candidate, used by "Run")
                                            # 1 = hidden grading case (only used by "Submit")

    problem = relationship("CodingProblem", back_populates="test_cases")


class CodingSubmission(Base):
    __tablename__ = "coding_submissions"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    session_id = Column(Integer, ForeignKey("sessions.id", ondelete="CASCADE"), nullable=True)  # nullable: coding can be practiced standalone, not just inside a full interview session
    problem_id = Column(Integer, ForeignKey("coding_problems.id", ondelete="CASCADE"), index=True)

    code = Column(Text)
    language = Column(String, default="python")

    tests_passed = Column(Integer)
    tests_total = Column(Integer)
    complexity_estimate = Column(String, nullable=True)   # from coding_engine.grade_submission()
    cleanliness_score = Column(Float, nullable=True)
    naming_score = Column(Float, nullable=True)
    feedback = Column(Text, nullable=True)
    elo_after = Column(Float, nullable=True)

    submitted_at = Column(DateTime, default=utcnow)    


# ADD THIS CLASS to backend/models.py
# (append after CodingSubmission, or wherever you put the coding classes)
#
# Replaces the local-disk JSON files in ./replays/. One row per interview
# session, with the full event log stored as a JSON column — same shape
# as the old session_{id}.json manifest, just durable now instead of living
# on Railway's ephemeral filesystem.

class ReplayManifest(Base):
    __tablename__ = "replay_manifests"

    id = Column(Integer, primary_key=True)
    session_id = Column(Integer, ForeignKey("sessions.id", ondelete="CASCADE"), unique=True, nullable=False)
    user_name = Column(String)
    company = Column(String)
    role = Column(String)
    started_at = Column(DateTime, default=utcnow)
    ended_at = Column(DateTime, nullable=True)
    events = Column(JSON, default=list)  # same event shape as before: {"type", "timestamp", "data"}    


class QuestionEmbedding(Base):
    __tablename__ = "question_embeddings"

    id = Column(String, primary_key=True)  # matches QUESTION_BANK's own "id" field, e.g. "q1"
    text = Column(Text, nullable=False)
    difficulty = Column(Integer, nullable=False)
    topics = Column(JSON)      # list of strings
    companies = Column(JSON)   # list of strings
    embedding = Column(JSON, nullable=False)  # list of 384 floats from all-MiniLM-L6-v2

class RevokedToken(Base):
    """A single login token signed out before its expiry (logout on one
    device). Kept only until the token would have expired anyway; whole-
    account revocation uses users.token_version instead."""
    __tablename__ = "revoked_tokens"

    jti = Column(String(64), primary_key=True)
    expires_at = Column(DateTime, nullable=False, index=True)


class IdempotencyKey(Base):
    """One retry-safe request (api/idempotency.py): who sent which key, a hash
    of what they asked for, and the answer to give a retry. Kept for a day."""
    __tablename__ = "idempotency_keys"
    __table_args__ = (UniqueConstraint("user_id", "key", name="uq_idempotency_keys_user_id_key"),)

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    key = Column(String(128), nullable=False)
    fingerprint = Column(String(64), nullable=False)
    claim = Column(String(32), nullable=False)  # which request is doing the work
    claimed_at = Column(DateTime, nullable=False)
    finished = Column(Boolean, nullable=False, default=False, server_default=false())
    response = Column(JSON, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)


class AICall(Base):
    """One finished AI call (ai_calls.py). Never the prompt, the reply or the user."""
    __tablename__ = "ai_calls"

    id = Column(Integer, primary_key=True)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)
    feature = Column(String(64), nullable=False)  # the purpose: "scoring", "coding_hint", ...
    model = Column(String(64), nullable=False)
    outcome = Column(String(32), nullable=False)  # "ok", or why not (llm/core.py _outcome)
    error_type = Column(String(64), nullable=True)
    attempts = Column(Integer, nullable=False)
    latency_ms = Column(Integer, nullable=False)
    input_tokens = Column(Integer, nullable=False)
    output_tokens = Column(Integer, nullable=False)
    cache_creation_input_tokens = Column(Integer, nullable=False)
    cache_read_input_tokens = Column(Integer, nullable=False)
    cost_micro_usd = Column(Integer, nullable=False)
    request_id = Column(String(64), nullable=True)


class SetupMark(Base):
    """What the last start already put in this database (start.py)."""
    __tablename__ = "setup_marks"

    name = Column(String(32), primary_key=True)
    fingerprint = Column(String(64), nullable=False)
