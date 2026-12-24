# backend/login_throttle.py
# Per-account backoff for password checks (login, change-password).
#
# The per-IP limit (5 logins a minute) stops one machine; it does nothing
# against a botnet trying one account's password from thousands of
# addresses. This counts failures per account instead: the first
# FREE_FAILURES are free, then each further failure locks the account's
# password check for twice as long as the last (30 s, 1 min, 2 min, ... up to
# 15 min). A correct password while locked is still refused, so guessing
# cannot continue during the lock; a success after it clears the count.
#
# Keyed by a hash of the normalised email, whether or not an account uses it,
# so the reply never reveals which emails are registered, and no email is
# stored in Redis in the clear. Shared through Redis when it is available;
# otherwise each process keeps its own bounded table (a lock then holds per
# process, never fails open).

from __future__ import annotations

import hashlib
import threading
import time
from collections import OrderedDict

FREE_FAILURES = 5
BASE_LOCK_SECONDS = 30
MAX_LOCK_SECONDS = 15 * 60
# A failure is forgotten this long after the last one.
FAILURE_MEMORY_SECONDS = 24 * 60 * 60
_MAX_LOCAL_ENTRIES = 50_000


def lock_seconds(failures: int) -> int:
    """How long the account is locked after its `failures`-th failure."""
    if failures < FREE_FAILURES:
        return 0
    return min(MAX_LOCK_SECONDS, BASE_LOCK_SECONDS * 2 ** (failures - FREE_FAILURES))


def _key(identity: str) -> str:
    return "login_fail:" + hashlib.sha256(identity.strip().lower().encode()).hexdigest()[:32]


class LoginThrottle:
    def __init__(self, redis_client=None, clock=time.time):
        self.redis = redis_client
        self.clock = clock
        self._local: OrderedDict[str, tuple[int, float, float]] = OrderedDict()  # key -> (failures, locked_until, last)
        self._lock = threading.Lock()

    # -- storage ---------------------------------------------------------
    def _get(self, key: str) -> tuple[int, float]:
        if self.redis is not None:
            try:
                data = self.redis.hgetall(key)
                return int(data.get("n", 0)), float(data.get("until", 0))
            except Exception:  # noqa: S110 (Redis down: fall through to the local table)
                pass
        with self._lock:
            n, until, last = self._local.get(key, (0, 0.0, 0.0))
            if n and self.clock() - last > FAILURE_MEMORY_SECONDS:
                self._local.pop(key, None)
                return 0, 0.0
            return n, until

    def _put(self, key: str, failures: int, until: float) -> None:
        if self.redis is not None:
            try:
                pipe = self.redis.pipeline()
                pipe.hset(key, mapping={"n": failures, "until": until})
                pipe.expire(key, FAILURE_MEMORY_SECONDS)
                pipe.execute()
                return
            except Exception:  # noqa: S110 (Redis down: the local table still counts)
                pass
        with self._lock:
            self._local[key] = (failures, until, self.clock())
            self._local.move_to_end(key)
            while len(self._local) > _MAX_LOCAL_ENTRIES:
                self._local.popitem(last=False)

    # -- API -------------------------------------------------------------
    def retry_after(self, identity: str) -> int:
        """Seconds until a password check for this account is allowed again
        (0 = allowed now)."""
        _, until = self._get(_key(identity))
        return max(0, int(until - self.clock() + 0.999))

    def record_failure(self, identity: str) -> int:
        """Counts a failed check; returns the lock it starts, in seconds."""
        key = _key(identity)
        failures, _ = self._get(key)
        if self.redis is not None:
            try:
                failures = int(self.redis.hincrby(key, "n", 1)) - 1  # atomic across workers
            except Exception:  # noqa: S110 (Redis down: the local table still counts)
                pass
        failures += 1
        lock = lock_seconds(failures)
        self._put(key, failures, self.clock() + lock if lock else 0.0)
        return lock

    def reset(self, identity: str) -> None:
        key = _key(identity)
        if self.redis is not None:
            try:
                self.redis.delete(key)
            except Exception:  # noqa: S110 (Redis down: the local table still counts)
                pass
        with self._lock:
            self._local.pop(key, None)
