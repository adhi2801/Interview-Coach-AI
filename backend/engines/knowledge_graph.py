import structlog
import llm
from llm import make_client
from dotenv import load_dotenv
from sqlalchemy.orm import Session
from database import SessionLocal
from models import Topic, TopicPrerequisite, CompanyTopicWeight

load_dotenv()

logger = structlog.get_logger()


def _call_claude_topic_list(client, feature: str, **request) -> tuple:
    """
    Returns (topics: list, failed: bool). This distinction is the whole
    point — a real empty answer from Claude ([], failed=False) and Claude
    failing ([], failed=True) used to be indistinguishable to every caller,
    which meant a genuine "no gaps found" and "the gap detector broke"
    rendered identically to the candidate. failed=True lets callers
    propagate that honestly instead of quietly presenting a failure as a
    clean result. Any failure counts, a spent budget included: gap analysis
    is an extra on top of a score that has already been computed.

    The system prompt (the full topic list) is identical on every call, so
    it is marked for prompt caching.
    """
    try:
        return llm.complete_json(client, feature=feature, cache_system=True, **request), False
    except Exception as e:
        logger.error("knowledge_graph_claude_call_failed", feature=feature, error=str(e), error_type=type(e).__name__)
        return [], True


_topic_names_cache = None


def _get_cached_topic_names() -> list:
    global _topic_names_cache
    if _topic_names_cache is None:
        db = SessionLocal()
        try:
            _topic_names_cache = [t.name for t in db.query(Topic).all()]
        finally:
            db.close()
    return _topic_names_cache


class KnowledgeGapGraph:
    def __init__(self):
        self.client = make_client()

    def extract_gaps(self, question: str, answer: str, technical_score: float, company: str = None) -> tuple:
        """
        Returns (study_plan: list, gap_analysis_failed: bool). A score >= 7.0
        skipping gap analysis is an honest, deliberate skip (failed=False) —
        only a genuine Claude failure after retries sets failed=True.
        """
        if technical_score >= 7.0:
            return [], False

        db_topics = _get_cached_topic_names()
        topic_list_str = ", ".join(db_topics)

        failed_topics, call_failed = _call_claude_topic_list(
            self.client,
            "gap_analysis",
            max_tokens=200,
            system=f"""Return only a JSON list of topic strings. No explanation. No markdown.
            You MUST choose only from this exact list of valid topics — do not invent new ones:
            {topic_list_str}
            If none of these topics genuinely apply, return an empty list [].""",
            messages=[{"role": "user", "content":
                f"What CS topics from the list did this answer fail to address properly?\n"
                f"Question: {question}\nAnswer: {answer}\n"
                f"Return maximum 3 topics as a JSON list like: [\"topic_name\", \"topic_name\"]"}]
        )

        if call_failed:
            return [], True

        db = SessionLocal()
        study_plan = []
        try:
            for topic_name in failed_topics:
                topic_key = topic_name.lower().replace(" ", "_")
                topic = db.query(Topic).filter(Topic.name == topic_key).first()

                if topic:
                    prereqs = self._get_prerequisites(db, topic.id)
                    company_weight = self._get_company_weight(db, topic.id, company)
                    study_plan.append({
                        "gap": topic_name,
                        "prerequisites_to_study_first": prereqs,
                        "urgency": self._compute_urgency(technical_score, company_weight),
                        "category": topic.category,
                        "topic_difficulty": topic.difficulty_level,
                        "company_relevance": company_weight
                    })
        finally:
            db.close()

        return study_plan, False

    def identify_topics_addressed(self, question: str, answer: str) -> tuple:
        """Returns (topics: list, call_failed: bool) — same honest-failure pattern as extract_gaps."""
        db_topics = _get_cached_topic_names()
        topic_list_str = ", ".join(db_topics)

        topics, call_failed = _call_claude_topic_list(
            self.client,
            "topics_addressed",
            max_tokens=150,
            system=f"""Return only a JSON list of topic strings. No explanation. No markdown.
            You MUST choose only from this exact list of valid topics — do not invent new ones:
            {topic_list_str}
            List every topic this answer meaningfully engaged with, regardless of quality.
            If none apply, return an empty list [].""",
            messages=[{"role": "user", "content":
                f"Which CS topics from the list did this answer engage with?\n"
                f"Question: {question}\nAnswer: {answer}\n"
                f"Return maximum 4 topics as a JSON list like: [\"topic_name\", \"topic_name\"]"}]
        )

        return [t.lower().replace(" ", "_") for t in topics if isinstance(t, str)], call_failed

    def _get_company_weight(self, db: Session, topic_id: int, company: str = None) -> float:
        if not company:
            return 1.0
        entry = db.query(CompanyTopicWeight).filter(
            CompanyTopicWeight.topic_id == topic_id,
            CompanyTopicWeight.company == company.lower()
        ).first()
        return entry.weight if entry else 1.0

    def _compute_urgency(self, technical_score: float, company_weight: float) -> str:
        severity = (10 - technical_score) * company_weight
        if severity >= 14:
            return "critical"
        elif severity >= 9:
            return "high"
        elif severity >= 5:
            return "medium"
        return "low"

    def _get_prerequisites(self, db: Session, topic_id: int) -> list:
        rows = (db.query(Topic.name)
                .join(TopicPrerequisite, TopicPrerequisite.prerequisite_id == Topic.id)
                .filter(TopicPrerequisite.topic_id == topic_id)
                .order_by(TopicPrerequisite.id))
        return [name for (name,) in rows]

    def get_full_study_path(self, topic_name: str) -> list:
        """Everything the topic rests on, each topic after what it needs, the
        topic itself last; [] for an unknown topic. The whole graph (93 topics,
        about as many links) is read once, not queried topic by topic."""
        db = SessionLocal()
        try:
            names = dict(db.query(Topic.id, Topic.name).all())
            links = (db.query(TopicPrerequisite.topic_id, TopicPrerequisite.prerequisite_id)
                     .order_by(TopicPrerequisite.id).all())
        finally:
            db.close()

        needs = {}
        for topic_id, prerequisite_id in links:
            needs.setdefault(names.get(topic_id), []).append(names.get(prerequisite_id))
        known = set(names.values())
        visited = set()
        path = []

        def visit(name):
            if name in visited or name not in known:
                return
            visited.add(name)
            for need in needs.get(name, []):
                visit(need)
            path.append(name)

        visit(topic_name.lower().replace(" ", "_"))
        return path
