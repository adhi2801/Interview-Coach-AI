# backend/redis_client.py
# The app's one Redis connection pool, behind a circuit breaker. Redis is
# optional everywhere: a call that fails (or is refused while the breaker is
# open) raises, and each caller falls back to its own local copy.

import os
from functools import lru_cache

import redis

import circuit_breaker

# redis-py waits for a reply forever by default, so a server that accepts
# connections but never answers would hang the request.
TIMEOUT_S = 1.0


def _is_outage(exc: Exception) -> bool:
    return isinstance(exc, (redis.ConnectionError, redis.TimeoutError))


class _GuardedPipeline(redis.client.Pipeline):
    def execute(self, *args, **kwargs):
        with circuit_breaker.redis.guard(_is_outage):
            return super().execute(*args, **kwargs)


class GuardedRedis(redis.Redis):
    def execute_command(self, *args, **options):
        with circuit_breaker.redis.guard(_is_outage):
            return super().execute_command(*args, **options)

    def pipeline(self, transaction=True, shard_hint=None):
        return _GuardedPipeline(self.connection_pool, self.response_callbacks, transaction, shard_hint)


@lru_cache(maxsize=1)
def connect() -> GuardedRedis | None:
    """The shared client, or None when no REDIS_URL is set. It is returned
    even if the server is down now, so the app picks Redis up again when it
    comes back instead of running without it until the next restart."""
    url = os.getenv("REDIS_URL", "").strip()
    if not url:
        return None
    return GuardedRedis.from_url(url, decode_responses=True,
                                 socket_connect_timeout=TIMEOUT_S, socket_timeout=TIMEOUT_S)
