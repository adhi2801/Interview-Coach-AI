# backend/engines/drafts.py
# Several drafts of the same thing, written side by side. A draft is a tuple of
# (what was written, what is wrong with it, how near it is to an earlier one).

from __future__ import annotations

import contextvars
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait

from ai_budget import AIBudgetExceeded


def together(draft, extras: list[str], left) -> list[tuple]:
    """The drafts to choose from; an error only if none came back. Nobody
    waits for a slow one once there is a good one, or, when `left()` has
    run out, any at all: one stuck call must not hold up the interview."""
    if len(extras) == 1:
        return [draft(extras[0])]
    done, errors = [], []
    pool = ThreadPoolExecutor(len(extras))
    # Each carries this request's context, so its calls are charged to the same person.
    waiting = {pool.submit(contextvars.copy_context().run, draft, extra) for extra in extras}
    pool.shutdown(wait=False)
    while waiting and not any(not faults for _, faults, _ in done):
        back, waiting = wait(waiting, timeout=max(0.0, left()) if done else None, return_when=FIRST_COMPLETED)
        if not back:
            break
        for job in back:
            try:
                done.append(job.result())
            except Exception as e:
                errors.append(e)
    if not done:
        raise next((e for e in errors if isinstance(e, AIBudgetExceeded)), errors[0])
    return done
