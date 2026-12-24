# backend/tests/test_security_headers.py
#
# Every response carries the security headers, errors included, and nothing
# personal may be cached.

import pytest

from api.session_cookie import COOKIE_NAME
from tests.test_api import client, db_factory, signup  # noqa: F401  (fixtures)

EXPECTED = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
}


@pytest.mark.parametrize("path, status", [("/", 200), ("/no-such-route", 404), ("/user/sessions", 401)])
def test_every_response_has_the_headers(client, path, status):  # noqa: F811
    res = client.get(path)
    assert res.status_code == status
    assert {k: res.headers.get(k) for k in EXPECTED} == EXPECTED


def test_hsts_only_over_https(client):  # noqa: F811
    assert "strict-transport-security" not in client.get("/").headers
    assert "max-age=31536000" in client.get("/", headers={"X-Forwarded-Proto": "https"}).headers["strict-transport-security"]


def test_personal_responses_are_never_cached(client):  # noqa: F811
    headers, _ = signup(client)
    assert client.get("/user/me/export", headers=headers).headers["cache-control"] == "no-store"
    # The cookie counts as well as the bearer header, even an expired one.
    assert client.get("/user/sessions", headers={"Cookie": f"{COOKIE_NAME}=junk"}).headers["cache-control"] == "no-store"
    assert client.post("/auth/login", json={"email": "a@example.com", "password": "nope-nope"}).headers["cache-control"] == "no-store"


def test_the_public_catalogue_stays_cacheable(client):  # noqa: F811
    assert client.get("/topics").headers.get("cache-control") != "no-store"


def test_the_interactive_docs_still_load(client):  # noqa: F811
    res = client.get("/docs")
    assert res.status_code == 200 and "content-security-policy" not in res.headers
