// The question a visitor can answer on the landing page. The server asks and
// grades the same one: backend/engines/starter.py, kept equal by
// backend/tests/test_starter.py. The object is plain JSON so that test can read it.
export const STARTER = {
  "question": "Someone double-clicks the button on your sign-up page, so your server gets the same request twice, a few milliseconds apart. How do you make sure only one account is created, and what does the second request get back?",
  "scenario": "Someone double-clicks the button on your sign-up page, so your server gets the same request twice, a few milliseconds apart.",
  "constraints": [
    "Two servers may each get one of the requests",
    "The person must not see an error"
  ],
  "ask": "How do you make sure only one account is created, and what does the second request get back?",
  "category": "system_design"
};
