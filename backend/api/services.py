# backend/api/services.py
# Process-wide singletons every router shares: the engines, external
# clients, and the per-user daily token budget. Routers reference these as
# `services.<name>` (not `from api.services import <name>`) so tests can
# swap any of them in one place.

import threading

from dotenv import load_dotenv

from code_executor import CodeExecutor
from coding_engine import CodingEngine
from engines.clarifier import Clarifier
from engines.adaptive_difficulty import AdaptiveDifficultyEngine
from engines.drill import DrillCoach
from engines.company_dna import CompanyDNAEngine
from engines.knowledge_graph import KnowledgeGapGraph
from engines.marking import AnswerMarker
from engines.own_code import OwnCodeInterviewer
from engines.peer_comparison import PeerComparisonEngine
from engines.pushback import PushbackInterviewer
from engines.replay_system import ReplaySystem
from engines.scoring import MultiDimensionalScorer
from engines.transcriber import Transcriber
from login_throttle import LoginThrottle
from redis_client import connect
from repo_reader import RepoReader
from timeutil import utcnow

load_dotenv()

redis_client = connect()

login_throttle = LoginThrottle(redis_client)

difficulty_engine = AdaptiveDifficultyEngine()
scorer = MultiDimensionalScorer()
marker = AnswerMarker()
company_engine = CompanyDNAEngine()
gap_engine = KnowledgeGapGraph()
peer_engine = PeerComparisonEngine()
replay_system = ReplaySystem()
pushback = PushbackInterviewer()
clarifier = Clarifier()
own_code = OwnCodeInterviewer()
drill_coach = DrillCoach(lambda texts: difficulty_engine.vector_store.embedder.encode(texts))
repo_reader = RepoReader()
coding_engine = CodingEngine()
code_executor = CodeExecutor()
transcriber = Transcriber()

DAILY_TOKEN_BUDGET = 20000  # tune this — rough starting point for a free-tier user
GUEST_DAILY_TOKEN_BUDGET = 4000  # about one short interview: enough to try it, not to farm it


def estimate_tokens(text: str) -> int:
    # Rough approximation: ~4 characters per token for English text.
    # Not exact, but doesn't need to be — this is a budget GUARD, not billing.
    return len(text) // 4


# Flat estimate for the model's side of one AI call (the generated question,
# hint or review), charged on top of the caller's own text.
AI_CALL_BASE_TOKENS = 300

# Per-process budget counters, used only while Redis is unavailable.
_local_budget: dict[str, int] = {}
_local_budget_lock = threading.Lock()


def _charge_locally(key: str, estimated_tokens: int, limit: int) -> bool:
    with _local_budget_lock:
        for old in [k for k in _local_budget if not k.endswith(key[-10:])]:
            del _local_budget[old]  # yesterday's counters
        total = _local_budget.get(key, 0) + estimated_tokens
        if total > limit:
            return False
        _local_budget[key] = total
        return True


def check_and_charge_token_budget(user_id: int, estimated_tokens: int, limit: int = DAILY_TOKEN_BUDGET) -> bool:
    """Returns True if the user is under budget and the charge was applied,
    False if they're over budget and should be rejected.

    Charge first, then check: INCRBY is atomic, so two requests at once can
    never both slip under the limit (reading, then writing, let them). An
    over-limit charge is taken back. Without Redis (or when it errors) each
    process keeps its own counter, so the cap still holds per process
    instead of failing open; the app-wide AI budget (ai_budget.py) caps the
    total either way."""
    if not user_id:
        return True
    key = f"token_budget:{user_id}:{utcnow().strftime('%Y-%m-%d')}"
    if redis_client:
        try:
            pipe = redis_client.pipeline()
            pipe.incrby(key, estimated_tokens)
            pipe.expire(key, 60 * 60 * 26)  # slightly over 24h so it always outlives "today" in any timezone
            total = int(pipe.execute()[0])
            if total > limit:
                redis_client.decrby(key, estimated_tokens)
                return False
            return True
        except Exception:  # noqa: S110
            pass  # Redis down mid-request: the local counter takes over
    return _charge_locally(key, estimated_tokens, limit)


def refund_token_budget(user_id: int, estimated_tokens: int) -> None:
    """Gives back a charge whose work never happened."""
    key = f"token_budget:{user_id}:{utcnow().strftime('%Y-%m-%d')}"
    if redis_client:
        try:
            redis_client.decrby(key, estimated_tokens)
            return
        except Exception:  # noqa: S110
            pass  # Redis down: the charge was, or will be, counted locally
    with _local_budget_lock:
        if key in _local_budget:
            _local_budget[key] = max(0, _local_budget[key] - estimated_tokens)
