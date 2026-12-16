"""The two emails Prompts sends: a team invite and a password reset.

Short, plain and safe: every value that came from a person (company name,
inviter's name) is HTML-escaped, and links are built from ARCEO_APP_URL, never
from the request's Host header (a forged Host would otherwise put an
attacker's domain in a reset email).
"""

from __future__ import annotations

import html
import os


def app_url() -> str:
    return (os.getenv("ARCEO_APP_URL") or os.getenv("ARCEO_OAUTH_ISSUER")
            or "https://app.arceoai.app").rstrip("/")


def link_url(token: str) -> str:
    return f"{app_url()}/join/{token}"


def _page(heading: str, lines: list[str], button: str, url: str, footer: str) -> str:
    e = html.escape
    body = "".join(f'<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#3f3f46">{e(t)}</p>' for t in lines)
    return (
        '<!doctype html><html><body style="margin:0;padding:24px;background:#fafafa;'
        'font-family:-apple-system,BlinkMacSystemFont,Inter,Segoe UI,Helvetica,Arial,sans-serif">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'
        '<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:12px;'
        'padding:32px" cellpadding="0" cellspacing="0"><tr><td>'
        '<p style="margin:0 0 20px;font-size:13px;letter-spacing:.08em;color:#18181b;font-weight:600">ARCEO</p>'
        f'<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#18181b">{e(heading)}</h1>'
        f'{body}'
        f'<p style="margin:20px 0"><a href="{e(url)}" style="display:inline-block;background:#2e2e2e;color:#ffffff;'
        f'text-decoration:none;padding:12px 20px;border-radius:8px;font-size:15px;font-weight:600">{e(button)}</a></p>'
        f'<p style="margin:0 0 8px;font-size:13px;color:#71717a">Or paste this link: {e(url)}</p>'
        f'<p style="margin:16px 0 0;font-size:13px;color:#71717a">{e(footer)}</p>'
        '</td></tr></table></td></tr></table></body></html>'
    )


def invite_email(company: str, inviter: str | None, url: str, days: int) -> dict:
    who = f"{inviter} invited you" if inviter else "You're invited"
    heading = f"Join {company} on Arceo"
    lines = [f"{who} to {company}'s shared AI prompts."]
    footer = f"This link works for {days} days."
    text = f"{heading}\n\n{lines[0]}\n\nJoin: {url}\n\n{footer}\n"
    return {"subject": heading, "html": _page(heading, lines, f"Join {company}", url, footer), "text": text}


def reset_email(url: str, minutes: int) -> dict:
    heading = "Reset your Arceo password"
    lines = ["Set a new password with this link."]
    footer = f"It works once, for {minutes} minutes. Didn't ask for this? Ignore this email."
    text = f"{heading}\n\n{lines[0]}\n\n{url}\n\n{footer}\n"
    return {"subject": heading, "html": _page(heading, lines, "Set a new password", url, footer), "text": text}
