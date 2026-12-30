# backend/tests/conftest.py
#
# Makes the suite hermetic: runs before any test module imports app code,
# so these values win over backend/.env (load_dotenv never overrides a
# variable that is already set). Nothing under test can reach the real
# Postgres, Redis, Sentry, or a paid API — on a laptop or in CI.

import os

os.environ["DATABASE_URL"] = "sqlite://"
os.environ["JWT_SECRET_KEY"] = "test-only-secret-key-that-is-long-enough-for-hs256"
os.environ["LLM_PROVIDER"] = "anthropic"
os.environ["GROQ_API_KEY"] = "test-key-never-sent"
os.environ["ANTHROPIC_API_KEY"] = "test-key-never-sent"
# A test whose fake client is not actually wired in must fail on a closed
# local port, not reach api.anthropic.com.
os.environ["ANTHROPIC_BASE_URL"] = "http://127.0.0.1:9"
os.environ["REDIS_URL"] = ""
os.environ["CLOUDFLARE_ACCOUNT_ID"] = os.environ["CLOUDFLARE_API_TOKEN"] = ""
os.environ["SENTRY_DSN"] = ""
os.environ["JUDGE0_API_KEY"] = ""
# Off unless a test turns it on (test_sandbox.py), as on a machine without it.
os.environ["SANDBOX_DIR"] = "no-sandbox-here"

import pytest  # noqa: E402  (the environment above comes first)


@pytest.fixture(autouse=True)
def closed_circuits():
    """The circuit breakers are process-wide; no test inherits another's outage."""
    import circuit_breaker
    for breaker in circuit_breaker.ALL:
        breaker.reset()
