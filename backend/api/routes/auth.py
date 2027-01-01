# backend/api/routes/auth.py
# Signup, login, token renewal, password change and reset, and signing out
# (this device or everywhere).

import hashlib
import os
import secrets
import uuid

import structlog
from fastapi import APIRouter, BackgroundTasks, Depends, Request, Response
from limits import parse as parse_limit

import mailer
from api import services
from api.deps import limiter, require_user_id, revoke_token
from api.errors import APIError
from accounts import purge_expired_guests
from api.schemas import ChangePasswordRequest, ClaimAccountRequest, ForgotPasswordRequest, LoginRequest, ResetPasswordRequest, SignupRequest
from api.session_cookie import COOKIE_NAME, clear_session_cookie, reject_cross_site_auth, set_session_cookie, wants_cookie
from auth import (
    RESET_TOKEN_TTL_MINUTES, access_token_expires_at, create_access_token, create_reset_token, hash_password,
    read_reset_token, reset_token_matches, validate_password_strength, verify_password,
)
from database import db_session
from models import User

logger = structlog.get_logger()
# Every auth route refuses a cross-site browser POST (see reject_cross_site_auth).
router = APIRouter(tags=["auth"], dependencies=[Depends(reject_cross_site_auth)])

# Checked when the email is unknown, so a missing account costs the same
# bcrypt time as a wrong password — response timing no longer reveals which
# emails are registered.
# Written out, because making one takes a small server seconds at every start.
_DUMMY_HASH = "$2b$12$WyfC62uKuH6X43hoHf2sBexE0P/LusuL8QIG.0lN1qA897zKSQm.u"  # gitleaks:allow


def _issue_token(user: User) -> str:
    # tv (token version) is compared on every request; see api.deps.
    return create_access_token({"user_id": user.id, "email": user.email, "tv": user.token_version or 0})


def _auth_response(user: User, request: Request, response: Response) -> dict:
    """Signs this caller in. The web app gets the token as an HttpOnly
    cookie and never sees it; other callers get it in the body."""
    token = _issue_token(user)
    body = {
        "user": {"id": user.id, "email": None if user.is_guest else user.email, "name": user.name,
                 "elo_rating": user.elo_rating, "is_guest": bool(user.is_guest)},
        "expires_at": access_token_expires_at(token),
    }
    if wants_cookie(request):
        set_session_cookie(response, request, token)
    else:
        body["access_token"] = token
    return body


@router.post("/auth/signup")
@limiter.limit("5/minute;20/day")
def signup(payload: SignupRequest, request: Request, response: Response):
    # Normalize email casing so "User@Example.com" and "user@example.com"
    # are always treated as the same account, both here and at login.
    email = payload.email.strip().lower()

    password_error = validate_password_strength(payload.password)
    if password_error:
        raise APIError(400, password_error)

    name = payload.name.strip()
    if not name:
        raise APIError(400, "Name cannot be empty")

    with db_session() as db:
        existing = db.query(User).filter(User.email == email).first()
        if existing:
            raise APIError(409, "An account with this email already exists")

        user = User(
            email=email,
            name=name,
            hashed_password=hash_password(payload.password),
            elo_rating=1200.0,
            token_version=0,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        logger.info("user_signed_up", user_id=user.id)
        return _auth_response(user, request, response)


GUEST_EMAIL_DOMAIN = "guest.invalid"  # RFC 2606: can never be a real mailbox


@router.post("/auth/guest")
@limiter.limit("3/hour;10/day")
def start_guest(request: Request, response: Response):
    """Try the app without signing up: a throwaway account with no email or
    usable password, a smaller daily AI allowance, and deletion after
    accounts.GUEST_TTL unless claimed. Limited per IP so it cannot be used to
    mint accounts in bulk."""
    with db_session() as db:
        purge_expired_guests(db)
        user = User(
            email=f"{uuid.uuid4().hex}@{GUEST_EMAIL_DOMAIN}",
            name="Guest",
            hashed_password=hash_password(secrets.token_urlsafe(32)),  # never shown: nobody can log in with it
            elo_rating=1200.0,
            token_version=0,
            is_guest=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        logger.info("guest_started", user_id=user.id)
        return _auth_response(user, request, response)


@router.post("/auth/claim")
@limiter.limit("5/minute")
def claim_guest_account(payload: ClaimAccountRequest, request: Request, response: Response,
                        user_id: int = Depends(require_user_id)):
    """A guest keeps everything they did by adding an email and password."""
    email = payload.email.strip().lower()
    password_error = validate_password_strength(payload.password)
    if password_error:
        raise APIError(400, password_error)
    name = payload.name.strip()
    if not name:
        raise APIError(400, "Name cannot be empty")
    with db_session() as db:
        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.is_guest:
            raise APIError(409, "This account already has an email and password")
        if db.query(User).filter(User.email == email).first():
            raise APIError(409, "An account with this email already exists")
        user.email, user.name, user.is_guest = email, name, False
        user.hashed_password = hash_password(payload.password)
        user.token_version = (user.token_version or 0) + 1  # the guest token no longer works
        db.commit()
        db.refresh(user)
        logger.info("guest_claimed", user_id=user.id)
        return _auth_response(user, request, response)


def _locked_out(retry_after: int) -> APIError:
    minutes = max(1, round(retry_after / 60))
    when = f"{retry_after} seconds" if retry_after < 90 else f"{minutes} minutes"
    return APIError(429, f"Too many wrong passwords for this account. Try again in {when}, or reset your password.",
                    headers={"Retry-After": str(retry_after)})


@router.post("/auth/login")
@limiter.limit("5/minute;100/hour")
def login(payload: LoginRequest, request: Request, response: Response):
    email = payload.email.strip().lower()

    # Per-account backoff (login_throttle.py), checked before the password so
    # a lock also stops correct guesses. Same for unknown emails.
    wait = services.login_throttle.retry_after(email)
    if wait:
        raise _locked_out(wait)

    with db_session() as db:
        user = db.query(User).filter(User.email == email).first()
        password_ok = verify_password(payload.password, user.hashed_password if user else _DUMMY_HASH)
        if not user or not password_ok:
            lock = services.login_throttle.record_failure(email)
            if lock:
                logger.warning("login_locked", lock_seconds=lock, user_id=user.id if user else None)
                raise _locked_out(lock)
            raise APIError(401, "Invalid email or password")

        services.login_throttle.reset(email)
        logger.info("user_logged_in", user_id=user.id)
        return _auth_response(user, request, response)


@router.post("/auth/refresh")
@limiter.limit("30/minute")
def refresh_token(request: Request, response: Response, user_id: int = Depends(require_user_id)):
    """A fresh day-long token for a still-valid one. The app calls this
    while in use, so short-lived tokens don't log active users out.
    Revoked tokens (sign out everywhere, password change) can't renew."""
    with db_session() as db:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise APIError(401, "Account not found. Please log in again.")
        return _auth_response(user, request, response)


FORGOT_PASSWORD_REPLY = {
    "status": "ok",
    "message": "If an account uses that email, a reset link is on its way. It works for 30 minutes.",
}


def _send_reset_email(email: str, link: str) -> None:
    body = (
        "Someone asked to reset the password for your InterviewCoach account.\n\n"
        f"Choose a new password here (the link works once, for {RESET_TOKEN_TTL_MINUTES} minutes):\n{link}\n\n"
        "If this wasn't you, ignore this email; your password hasn't changed."
    )
    sent = mailer.send_email(email, "Reset your InterviewCoach password", body)
    # Local development without SMTP: print the link so the flow can be
    # tried. Never logged anywhere else — the link is a credential.
    if not sent and link.startswith(("http://localhost", "http://127.0.0.1")):
        logger.warning("password_reset_link_for_local_dev", link=link)


# Reset emails one address can receive, whoever asks: stops the form being
# used to flood someone's inbox from many IPs.
RESET_EMAILS_PER_ADDRESS = parse_limit("3/hour")


def _may_mail(email: str) -> bool:
    if not limiter.enabled:
        return True
    digest = hashlib.sha256(email.encode()).hexdigest()[:32]
    return limiter.limiter.hit(RESET_EMAILS_PER_ADDRESS, "reset_mail", digest)


@router.post("/auth/forgot-password")
@limiter.limit("3/minute;10/hour")
def forgot_password(payload: ForgotPasswordRequest, request: Request, background: BackgroundTasks):
    """Emails a reset link. Replies the same way whether or not the email
    has an account (and whether or not its hourly cap is used up), and sends
    after replying, so neither the answer nor its timing reveals who is
    registered."""
    email = payload.email.strip().lower()
    with db_session() as db:
        user = db.query(User).filter(User.email == email).first()
        if user and not _may_mail(email):
            logger.warning("password_reset_mail_capped", user_id=user.id)
        elif user:
            token = create_reset_token(user.id, user.hashed_password)
            base = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
            background.add_task(_send_reset_email, user.email, f"{base}/reset-password#token={token}")
            logger.info("password_reset_requested", user_id=user.id)
        return FORGOT_PASSWORD_REPLY


@router.post("/auth/reset-password")
@limiter.limit("5/minute;20/hour")
def reset_password(payload: ResetPasswordRequest, request: Request, response: Response):
    """Sets a new password from a reset link, signs out every device and
    logs this one in."""
    claims = read_reset_token(payload.token)
    if not claims:
        raise APIError(400, "This reset link has expired or isn't valid. Ask for a new one.")
    password_error = validate_password_strength(payload.new_password)
    if password_error:
        raise APIError(400, password_error)

    with db_session() as db:
        user = db.query(User).filter(User.id == claims["user_id"]).with_for_update().first()
        if not user or not reset_token_matches(claims, user.hashed_password):
            raise APIError(400, "This reset link has already been used or has expired. Ask for a new one.")
        user.hashed_password = hash_password(payload.new_password)
        user.token_version = (user.token_version or 0) + 1
        db.commit()
        db.refresh(user)
        services.login_throttle.reset(user.email)  # proved control of the mailbox
        logger.info("password_reset", user_id=user.id)
        return _auth_response(user, request, response)


@router.post("/auth/change-password")
@limiter.limit("5/minute")
def change_password(payload: ChangePasswordRequest, request: Request, response: Response,
                    user_id: int = Depends(require_user_id)):
    """Changes the password and signs out every other device (all earlier
    tokens are revoked); returns a fresh token for this one."""
    password_error = validate_password_strength(payload.new_password)
    if password_error:
        raise APIError(400, password_error)

    with db_session() as db:
        user = db.query(User).filter(User.id == user_id).with_for_update().first()
        if not user:
            raise APIError(401, "Account not found. Please log in again.")
        # A stolen session must not become a way to guess the password.
        wait = services.login_throttle.retry_after(user.email)
        if wait:
            raise _locked_out(wait)
        if not verify_password(payload.current_password, user.hashed_password):
            lock = services.login_throttle.record_failure(user.email)
            if lock:
                raise _locked_out(lock)
            raise APIError(400, "Current password is incorrect")
        services.login_throttle.reset(user.email)
        if verify_password(payload.new_password, user.hashed_password):
            raise APIError(400, "New password must be different from the current one")

        user.hashed_password = hash_password(payload.new_password)
        user.token_version = (user.token_version or 0) + 1
        db.commit()
        db.refresh(user)
        logger.info("password_changed", user_id=user_id)
        return _auth_response(user, request, response)


@router.post("/auth/logout-all")
def logout_everywhere(request: Request, response: Response, user_id: int = Depends(require_user_id)):
    """Revokes every token for this account, including the caller's."""
    with db_session() as db:
        user = db.query(User).filter(User.id == user_id).with_for_update().first()
        if user:
            user.token_version = (user.token_version or 0) + 1
            db.commit()
        logger.info("signed_out_everywhere", user_id=user_id)
    clear_session_cookie(response, request)
    return {"status": "ok"}


@router.post("/auth/logout")
def logout(request: Request, response: Response):
    """Signs this device out: its token (bearer header, else the session
    cookie) is revoked until it would have expired, so a copy of it stops
    working too, and the cookie is dropped. Never fails: a missing or
    already-invalid token just means there is nothing left to revoke."""
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else request.cookies.get(COOKIE_NAME)
    if revoke_token(token):
        logger.info("signed_out")
    clear_session_cookie(response, request)
    return {"status": "ok"}
