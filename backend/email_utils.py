"""Email transport, configured by environment.

Two ways to send, checked in this order:

  * Resend's HTTP API (RESEND_API_KEY). Batches of up to 100 in one request,
    so a 200-person invite goes out in two calls instead of 200.
  * SMTP via the stdlib (SMTP_HOST, ...). Works with any SMTP provider,
    Resend's included (smtp.resend.com, user "resend", password = the API key).

No-op (returns False) when neither is configured, exactly like the Slack
webhook path: email is opt-in by the operator and never silently faked.

Env:
  RESEND_API_KEY  (optional; preferred when set)
  EMAIL_FROM      (sender, e.g. "Arceo <team@arceoai.app>"; falls back to SMTP_FROM)
  EMAIL_REPLY_TO  (optional Reply-To)
  SMTP_HOST       (absence disables SMTP)
  SMTP_PORT       (default 587)
  SMTP_USER       (optional; login only if set)
  SMTP_PASSWORD
  SMTP_FROM       (default SMTP_USER, then "arceo@localhost")
  SMTP_USE_TLS    (default "true"; set "false" to skip STARTTLS)
"""
from __future__ import annotations

import json
import os
import smtplib
import ssl
import urllib.error
import urllib.request
from email.message import EmailMessage

RESEND_BATCH_URL = "https://api.resend.com/emails/batch"
RESEND_BATCH_MAX = 100


def smtp_configured() -> bool:
    return bool(os.getenv("SMTP_HOST"))


def email_configured() -> bool:
    """Whether the server can send email at all (either transport)."""
    return bool(os.getenv("RESEND_API_KEY")) or smtp_configured()


def _sender() -> str:
    return (os.getenv("EMAIL_FROM") or os.getenv("SMTP_FROM") or os.getenv("SMTP_USER")
            or "arceo@localhost")


def _one_line(s: str) -> str:
    """Header values can't carry line breaks (header injection)."""
    return " ".join((s or "").split())


def send_email(to: str, subject: str, html: str, text: str | None = None) -> tuple[bool, str]:
    """Send one HTML email. Returns (sent, reason). Never raises."""
    if not to:
        return False, "no recipient"
    if not email_configured():
        return False, "email not configured"
    ok = send_many([{"to": to, "subject": subject, "html": html, "text": text}])
    return (True, "sent") if ok[0] else (False, "send failed")


def send_many(messages: list[dict]) -> list[bool]:
    """Send several emails ({to, subject, html, text?}). Returns one bool per
    message, in order. Never raises: a failure marks those messages False."""
    if not messages:
        return []
    if os.getenv("RESEND_API_KEY"):
        return _send_resend(messages)
    if smtp_configured():
        return _send_smtp(messages)
    return [False] * len(messages)


def _send_resend(messages: list[dict]) -> list[bool]:
    key = os.environ["RESEND_API_KEY"]
    sender, reply_to = _sender(), os.getenv("EMAIL_REPLY_TO")
    out: list[bool] = []
    for i in range(0, len(messages), RESEND_BATCH_MAX):
        chunk = messages[i:i + RESEND_BATCH_MAX]
        payload = []
        for m in chunk:
            item = {"from": sender, "to": [m["to"]], "subject": _one_line(m["subject"]), "html": m["html"]}
            if m.get("text"):
                item["text"] = m["text"]
            if reply_to:
                item["reply_to"] = reply_to
            payload.append(item)
        req = urllib.request.Request(
            RESEND_BATCH_URL, data=json.dumps(payload).encode(), method="POST",
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json",
                     "User-Agent": "arceo-server"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:  # noqa: S310 — fixed https URL
                ok = 200 <= r.status < 300
        except (urllib.error.URLError, TimeoutError, OSError):
            ok = False
        out.extend([ok] * len(chunk))
    return out


def _send_smtp(messages: list[dict]) -> list[bool]:
    """One connection for the whole list."""
    out = [False] * len(messages)
    try:
        host = os.environ["SMTP_HOST"]
        port = int(os.getenv("SMTP_PORT", "587"))
        user = os.getenv("SMTP_USER", "")
        password = os.getenv("SMTP_PASSWORD", "")
        use_tls = os.getenv("SMTP_USE_TLS", "true").lower() != "false"
        sender, reply_to = _sender(), os.getenv("EMAIL_REPLY_TO")
        with smtplib.SMTP(host, port, timeout=15) as server:
            if use_tls:
                server.starttls(context=ssl.create_default_context())
            if user:
                server.login(user, password)
            for i, m in enumerate(messages):
                try:
                    msg = EmailMessage()
                    msg["Subject"] = _one_line(m["subject"])
                    msg["From"] = sender
                    msg["To"] = _one_line(m["to"])
                    if reply_to:
                        msg["Reply-To"] = reply_to
                    msg.set_content(m.get("text") or "Open this email in an HTML-capable email client.")
                    msg.add_alternative(m["html"], subtype="html")
                    server.send_message(msg)
                    out[i] = True
                except Exception:  # noqa: BLE001 — one bad address mustn't stop the rest
                    out[i] = False
    except Exception:  # noqa: BLE001 — email failures must never break callers
        pass
    return out
