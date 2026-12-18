# backend/llm.py
# One place for everything the engines share about calling Claude: the model
# id, client construction, and parsing JSON out of a text reply. Previously
# the model string was hardcoded at 9 call sites and the fence-stripping
# regex was copy-pasted into 3 files.

import os
import re

import anthropic
from dotenv import load_dotenv

from ai_budget import BudgetedClient, ledger

load_dotenv()

# Override per environment (e.g. CLAUDE_MODEL=claude-sonnet-5) without a
# code change. The default is the model the app has been tuned against.
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-6")


def make_client(timeout: float = 30.0) -> BudgetedClient:
    """A Claude client metered against the app's daily AI budget (ai_budget.py):
    calls raise AIBudgetExceeded once today's real spend reaches the cap."""
    return BudgetedClient(anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"), timeout=timeout), ledger())


def strip_markdown_fence(raw: str) -> str:
    """Finds a ```json fenced block anywhere in the text (Claude sometimes adds
    a preamble like "Here's the JSON:"), else returns the text unchanged."""
    match = re.search(r"```(?:json)?\s*(.*?)\s*```", raw, re.DOTALL)
    return match.group(1).strip() if match else raw


def fence(tag: str, text: str, also_neutralize: tuple[str, ...] = ()) -> str:
    """Wraps untrusted text (a candidate's answer or code) in <tag> ... </tag>
    after neutralising any copy of that tag — and of any sibling tags used in
    the same prompt — inside it, so the text cannot close the fence early or
    fake another section of the prompt."""
    names = "|".join(re.escape(t) for t in (tag, *also_neutralize))
    pattern = re.compile(rf"<\s*(/?)\s*({names})\s*>", re.IGNORECASE)
    safe = pattern.sub(lambda m: f"[{m.group(1)}{m.group(2)}]", text)
    return f"<{tag}>\n{safe}\n</{tag}>"
