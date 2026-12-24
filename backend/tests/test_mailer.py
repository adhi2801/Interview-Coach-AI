import mailer


class FakeSMTP:
    sent = []

    def __init__(self, *args, **kwargs): pass
    def __enter__(self): return self
    def __exit__(self, *args): return False
    def starttls(self): pass
    def login(self, *args): pass
    def send_message(self, message): self.sent.append(message)


def test_email_has_a_text_and_an_html_version_saying_the_same(monkeypatch):
    monkeypatch.setenv("SMTP_HOST", "smtp.test")
    monkeypatch.setenv("MAIL_FROM", "coach@example.com")
    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSMTP)
    FakeSMTP.sent.clear()
    link = "https://example.com/reset?token=a&b=<x>"
    assert mailer.send_email("you@example.com", "Reset your password", f"Someone asked.\n\nChoose one:\n{link}")
    message = FakeSMTP.sent[0]
    text = message.get_body(("plain",)).get_content()
    page = message.get_body(("html",)).get_content()
    assert link in text and "Someone asked." in page
    # The link is a working button, and nothing in it can break out of the page.
    assert 'href="https://example.com/reset?token=a&amp;b=&lt;x&gt;"' in page
    assert "<x>" not in page and "<img" not in page
