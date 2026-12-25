# backend/engines/starter.py
# The question a visitor can answer on the landing page before signing up.
#
# It is written by hand, not by the model: the visitor sees it before they
# have an account, so it must be there at once, cost nothing to show, and be
# the same one the page displays. Only their answer costs an AI call.
# frontend/src/pages/landing/starter.js holds the same text; the test in
# tests/test_starter.py fails if the two ever differ.

_SCENARIO = "Someone double-clicks the button on your sign-up page, so your server gets the same request twice, a few milliseconds apart."
_ASK = "How do you make sure only one account is created, and what does the second request get back?"

STARTER_QUESTION = {
    "question": f"{_SCENARIO} {_ASK}",
    "scenario": _SCENARIO,
    "constraints": ["Two servers may each get one of the requests", "The person must not see an error"],
    "ask": _ASK,
    "category": "system_design",
    "sub_category": "Idempotency",
    # What a strong answer does (engines/scoring.py). Never sent to the page.
    "checks": [
        "Lets the database refuse the second account, for example with a unique constraint",
        "Says why checking first and then inserting is not enough on its own",
        "Says how the server recognises that both requests are the same attempt",
        "Gives the second request a normal answer, such as the account that was just made",
    ],
}
