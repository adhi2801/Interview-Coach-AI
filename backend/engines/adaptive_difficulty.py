from llm import fence, make_client
import random

from dotenv import load_dotenv
from rag.vector_store import QuestionVectorStore
from database import db_session
from engines import question_plan, question_stock
from engines.question_writer import QuestionWriter
from models import Topic, TopicPrerequisite

load_dotenv()

# The only categories the frontend badge is allowed to render.
# Keeps Claude's classification consistent with your Topic.category values
# instead of inventing new labels every call.
VALID_CATEGORIES = [
    "algorithms", "data_structures", "system_design", "distributed_systems",
    "databases", "behavioral", "leadership", "communication",
    "machine_learning", "concurrency", "security", "networking", "oop"
]

# Persona instructions layer ON TOP of the company-DNA mutation, not instead
# of it — a Hostile Google interview is still recognizably a Google interview,
# just delivered with more edge. "standard" adds nothing extra, since the
# company mutation alone already defines the baseline tone.
PERSONA_INSTRUCTIONS = {
    "standard": "",
    "hostile": (
        "Deliver this in a hostile, skeptical interviewer voice. Push back harder on "
        "assumptions, introduce a tougher constraint sooner than you normally would, "
        "and show little patience for vague or hand-wavy reasoning."
    ),
    "socratic": (
        "Deliver this in a Socratic voice: frame the problem as a guiding question "
        "that leads the candidate to discover the right approach themselves, rather "
        "than stating requirements directively."
    ),
    "exhausted": (
        "Deliver this in a terse, low-energy voice, as if this is the fifth interview "
        "of the day. Keep the scenario and the ask short and blunt. Minimal enthusiasm, "
        "no encouragement, just the facts of the problem."
    ),
}


# Real, documented target ELO bands per role — single source of truth,
# consistent with the same 800 + difficulty*100 formula select_question
# and update_elo already use. Roles not listed here simply have no
# benchmark shown on the frontend — no invented numbers.
ROLE_ELO_BANDS = {
    "Software Engineer — L3": {"label": "L3 Band", "low": 900, "high": 1049},
    "Senior Engineer — L4": {"label": "L4 Band", "low": 1050, "high": 1199},
    "Frontend Engineer — L4": {"label": "L4 Band", "low": 1050, "high": 1199},
    "Backend Engineer — L4": {"label": "L4 Band", "low": 1050, "high": 1199},
    "ML Engineer": {"label": "ML Band", "low": 1100, "high": 1249},
    "Staff Engineer — L5": {"label": "L5 Band", "low": 1200, "high": 1399},
    "Systems Architect": {"label": "Staff Band", "low": 1400, "high": 1599},
}


def difficulty_for(elo: float) -> int:
    return min(10, max(1, int((elo - 800) / 100)))


COMPANY_STYLES = {
    "google": "They leave something important unsaid, so the candidate has to ask or assume, and they care about edge cases.",
    "amazon": "They care about owning the outcome, frugality and acting before every fact is in. A budget or a deadline matters.",
    "meta": "They care about moving fast and deciding from data. The first version ships soon and is measured.",
    "microsoft": "Several teams are involved, and they care about how the candidate works with them and improves in steps.",
    "apple": "They care about the person using it: quality, privacy and speed they can feel.",
    "netflix": "The candidate makes the call alone with incomplete information, and owns what follows.",
    "startup": "There are few engineers and little time, so something has to be left out, and they ask what and why.",
}


class AdaptiveDifficultyEngine:
    def __init__(self):
        self.client = make_client()
        self.vector_store = QuestionVectorStore()
        self.writer = QuestionWriter(lambda: self.client, lambda texts: self.vector_store.embedder.encode(texts))

    @staticmethod
    def _style(company: str, persona: str) -> str:
        style = COMPANY_STYLES.get(company.lower(), "")
        return f"{style} {PERSONA_INSTRUCTIONS.get(persona, '')}".strip()

    def select_question(self, elo: float, company: str, role: str, failed_topic: str = None,
                        persona: str = "standard", asked: list[dict] | None = None) -> dict:
        """A new question at this person's level, on the skill they have met
        least; or, after a weak answer, on what that answer was missing. One
        that is already written and checked, if there is one that fits.
        `asked` is every question they had before, oldest first."""
        difficulty = difficulty_for(elo)
        asked = asked or []
        if not failed_topic:
            plans = self._next_plans(role, difficulty, asked)
            return self._first_ready(plans, company, persona, role, asked) or self._write(plans[0], company, persona, role, asked)
        target, category = self._foundation_of(failed_topic)
        # One step easier: this is to rebuild the footing, not to test it again.
        plan = question_plan.choose(role, max(1, difficulty - 1), asked, skill=category)
        return self._ready(plan, company, persona, role, asked, topic=target) or self._write(
            plan, company, persona, role, asked, feature="question_prerequisite", topic=target,
            about=f"Their last answer showed a gap in {failed_topic.replace('_', ' ')}, so make them use {target}, without naming it.")

    @staticmethod
    def _next_plans(role: str, difficulty: int, asked: list[dict]) -> list[question_plan.Plan]:
        """A plan for every skill this person has met least, all as good as each
        other. The same for the same history, so what is written ahead is asked."""
        rng = random.Random(f"{role} {len(asked)} {asked[-1].get('question') if asked else ''}")  # noqa: S311
        met = [q.get("category") for q in asked]
        first = question_plan.choose(role, difficulty, asked, rng=rng)
        others = [s for s in question_plan.skills_for(role) if s != first.skill and met.count(s) == met.count(first.skill) == 0]
        return [first, *(question_plan.choose(role, difficulty, asked, skill=s, rng=rng) for s in others)]

    def _first_ready(self, plans, company, persona, role, asked):
        return next(filter(None, (self._ready(plan, company, persona, role, asked) for plan in plans)), None)

    def _encode(self, texts):
        return self.vector_store.embedder.encode(texts)

    def _ready(self, plan, company, persona, role, asked, topic=""):
        return question_stock.take(plan, company=company, persona=persona, role=role, asked=asked, encode=self._encode, topic=topic)

    def _write(self, plan, company, persona, role, asked, feature="question_generate", topic="", about=""):
        return self.writer.write(
            plan, feature=feature, company=company, role=role, style=self._style(company, persona), asked=asked, about=about,
            keep=lambda q: question_stock.keep(q, plan, company=company, persona=persona, role=role, encode=self._encode, topic=topic))

    def write_ahead(self, elo: float, company: str, role: str, persona: str, asked: list[dict]) -> None:
        """While someone answers, has the question they are likely to get next
        written, if none is ready. If they turn out to need another, it is kept."""
        plans = self._next_plans(role, difficulty_for(elo), asked)
        if not self._first_ready(plans, company, persona, role, asked):
            self._write(plans[0], company, persona, role, asked)

    def select_followup_question(self, previous_question: str, previous_answer: str, elo: float,
                                 company: str, role: str, previous_category: str = None,
                                 persona: str = "standard", asked: list[dict] | None = None) -> dict:
        """A harder question on what the candidate has just said."""
        difficulty = min(10, difficulty_for(elo) + 1)
        asked = [q for q in asked or [] if q.get("question") != previous_question]  # staying on it is the point
        skill = previous_category if previous_category in VALID_CATEGORIES else "system_design"
        plan = question_plan.choose(role, difficulty, asked, skill=skill)
        material = "\n\n".join([
            fence("question", previous_question, also_neutralize=("candidate_answer", "earlier_question")),
            fence("candidate_answer", previous_answer, also_neutralize=("question", "earlier_question")),
            "This is a follow-up in the same situation. Pick the decision in their answer that carries the most weight, and change "
            "one fact so that it no longer holds or costs something. The scenario says what they chose and what has changed."])
        question = self.writer.write(plan, feature="question_followup", company=company, role=role,
                                     style=self._style(company, persona), asked=asked, material=material)
        return {**question, "follow_up": True}

    def _foundation_of(self, failed_topic: str) -> tuple[str, str]:
        """What to go back to when this topic went wrong, and its category."""
        with db_session() as db:
            topic = db.query(Topic).filter(Topic.name == failed_topic.lower().replace(" ", "_")).first()
            link = topic and db.query(TopicPrerequisite).filter(TopicPrerequisite.topic_id == topic.id).first()
            found = (link and db.query(Topic).filter(Topic.id == link.prerequisite_id).first()) or topic
            name = found.name.replace("_", " ") if found else failed_topic
            category = found.category if found else None
        return name, category if category in VALID_CATEGORIES else self._classify_topic_name(name)

    def _classify_topic_name(self, topic_name: str) -> str:
        name = topic_name.lower().replace(" ", "_")
        for cat in VALID_CATEGORIES:
            if cat in name:
                return cat
        return "system_design"

    def update_elo(self, current_elo: float, question_difficulty: int, score: float) -> float:
        K = 32
        question_elo = 800 + (question_difficulty * 100)
        expected = 1 / (1 + 10 ** ((question_elo - current_elo) / 400))
        actual = score / 10
        new_elo = current_elo + K * (actual - expected)
        return round(new_elo, 1)