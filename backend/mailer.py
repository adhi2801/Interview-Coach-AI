# backend/mailer.py
# Sends email over SMTP (plain text plus an HTML version of it), so any provider works (Resend, Postmark,
# SendGrid, SES, a Gmail app password). Configure with SMTP_HOST, SMTP_PORT
# (default 587, STARTTLS), SMTP_USERNAME, SMTP_PASSWORD and MAIL_FROM.

import html
import os
import re
import smtplib
from email.message import EmailMessage

import structlog

logger = structlog.get_logger()


def is_configured() -> bool:
    return bool(os.getenv("SMTP_HOST") and os.getenv("MAIL_FROM"))


def _as_html(subject: str, body: str) -> str:
    """The same words as the plain text, in the product's look: a sheet of
    paper on violet. A line that is only a link becomes the button. No images
    and no remote content, so nothing is tracked and nothing can fail to load."""
    blocks = []
    for paragraph in body.split("\n\n"):
        lines = []
        for line in paragraph.split("\n"):
            safe = html.escape(line)
            if re.fullmatch(r"https?://\S+", line):
                lines.append(
                    f'<a href="{safe}" style="display:inline-block;margin:18px 0 14px;padding:14px 26px;border-radius:10px;'
                    f'background:#1b1938;color:#ffffff;font-weight:700;text-decoration:none">{html.escape(subject)}</a>'
                    f'<br><span style="font-size:14px;color:#55537a;word-break:break-all">Or copy this link: {safe}</span>'
                )
            else:
                lines.append(safe)
        blocks.append(f'<p style="margin:0 0 18px;font-size:17px;line-height:1.6">{"<br>".join(lines)}</p>')
    return (
        '<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#1a1344">'
        '<div style="max-width:520px;margin:0 auto;padding:36px 32px 20px;border-radius:10px;background:#f4f5fb;'
        "color:#1b1938;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif\">"
        '<p style="margin:0 0 28px;font-size:18px;font-weight:800;letter-spacing:-0.03em;color:#d3203f">InterviewCoach</p>'
        f'<h1 style="margin:0 0 20px;font-size:27px;line-height:1.15;letter-spacing:-0.02em">{html.escape(subject)}</h1>'
        f'{"".join(blocks)}</div></body></html>'
    )


def send_email(to: str, subject: str, body: str) -> bool:
    """Returns whether the message was handed to the SMTP server. Never
    raises: callers run this in the background after responding."""
    if not is_configured():
        logger.warning("email_not_configured", subject=subject)
        return False
    message = EmailMessage()
    message["From"] = os.getenv("MAIL_FROM")
    message["To"] = to
    message["Subject"] = subject
    message.set_content(body)
    message.add_alternative(_as_html(subject, body), subtype="html")
    try:
        with smtplib.SMTP(os.getenv("SMTP_HOST"), int(os.getenv("SMTP_PORT", "587")), timeout=15) as smtp:
            smtp.starttls()
            if os.getenv("SMTP_USERNAME"):
                smtp.login(os.getenv("SMTP_USERNAME"), os.getenv("SMTP_PASSWORD", ""))
            smtp.send_message(message)
        return True
    except Exception as e:  # noqa: BLE001 — logged, and the user can ask again
        logger.error("email_send_failed", subject=subject, error=str(e))
        return False
