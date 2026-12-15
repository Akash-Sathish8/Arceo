"""Phase 2 (2026-12-15): email for a 200-person team.

Forgot password emails a one-hour, one-use reset link and answers the same
whether or not the account exists; admins email a join link to a pasted list.
Links always use ARCEO_APP_URL, never the request's Host header.
"""

from __future__ import annotations

import re
import uuid

import pytest

import email_utils
from tests.prompt_helpers import signup


@pytest.fixture()
def outbox(monkeypatch):
    sent: list[dict] = []
    monkeypatch.setenv("RESEND_API_KEY", "re_test_not_real")
    monkeypatch.setenv("ARCEO_APP_URL", "https://app.example.test")

    def fake_many(messages):
        sent.extend(messages)
        return [not m["to"].startswith("bounce") for m in messages]
    monkeypatch.setattr(email_utils, "send_many", fake_many)
    return sent


def _email(tag: str) -> str:
    return f"{tag}-{uuid.uuid4().hex[:8]}@example.com"


def _token(msg: dict) -> str:
    m = re.search(r"https://app\.example\.test/join/([A-Za-z0-9_-]+)", msg["html"])
    assert m, msg["html"]
    return m.group(1)


def test_email_status(client, monkeypatch):
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.delenv("SMTP_HOST", raising=False)
    assert client.get("/api/auth/email").json() == {"on": False}
    monkeypatch.setenv("RESEND_API_KEY", "x")
    assert client.get("/api/auth/email").json() == {"on": True}


def test_forgot_password_round_trip(client, outbox):
    me = signup(client, _email("fp"))
    r = client.post("/api/auth/forgot", json={"email": me["email"].upper()},
                    headers={"Host": "evil.example.com"})
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert len(outbox) == 1 and outbox[0]["to"] == me["email"]
    assert "evil" not in outbox[0]["html"] and "60 minutes" in outbox[0]["text"]
    tok = _token(outbox[0])
    assert client.get(f"/api/auth/invite/{tok}").json()["kind"] == "reset"
    r = client.post(f"/api/auth/invite/{tok}", json={"password": "brand-new-pw-1"})
    assert r.status_code == 200, r.text
    assert client.post("/api/auth/login", json={"email": me["email"], "password": "brand-new-pw-1"}).status_code == 200
    # One use only; the old session ended.
    assert client.post(f"/api/auth/invite/{tok}", json={"password": "again-again-1"}).status_code == 410
    assert client.get("/api/auth/me", headers=me["headers"]).status_code == 401


def test_forgot_password_never_says_who_has_an_account(client, outbox):
    r = client.post("/api/auth/forgot", json={"email": _email("nobody")})
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert outbox == []


def test_forgot_password_is_rate_limited_per_email(client, outbox):
    me = signup(client, _email("fpl"))
    codes = [client.post("/api/auth/forgot", json={"email": me["email"]}).status_code for _ in range(5)]
    assert codes[:3] == [200, 200, 200] and 429 in codes[3:]
    assert len(outbox) == 3


def test_only_the_newest_reset_link_works(client, outbox):
    me = signup(client, _email("fpn"))
    client.post("/api/auth/forgot", json={"email": me["email"]})
    client.post("/api/auth/forgot", json={"email": me["email"]})
    first, second = _token(outbox[0]), _token(outbox[1])
    assert client.post(f"/api/auth/invite/{first}", json={"password": "brand-new-pw-1"}).status_code == 410
    assert client.post(f"/api/auth/invite/{second}", json={"password": "brand-new-pw-1"}).status_code == 200


def test_forgot_password_without_email_set_up(client, monkeypatch):
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.delenv("SMTP_HOST", raising=False)
    assert client.post("/api/auth/forgot", json={"email": _email("x")}).status_code == 503


def test_admin_emails_invites(client, outbox):
    admin = signup(client, _email("boss"))
    mate = client.post("/api/team/links", headers=admin["headers"], json={"role": "editor"}).json()["token"]
    here = _email("already")
    assert client.post(f"/api/auth/invite/{mate}", json={"email": here, "password": "pw12345678"}).status_code == 200
    good = [_email("a"), _email("b"), f"bounce-{uuid.uuid4().hex[:6]}@example.com"]
    r = client.post("/api/team/invite-emails", headers=admin["headers"],
                    json={"emails": good + [here.upper(), "not an email", good[0]], "role": "viewer", "days": 30})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["sent"] == 2 and out["failed"] == [good[2]] and out["skipped"] == [here] and out["invalid"] == ["not an email"]
    assert len(outbox) == 3 and "30 days" in outbox[0]["text"]
    tok = _token(outbox[0])
    info = client.get(f"/api/auth/invite/{tok}").json()
    assert info["kind"] == "join" and info["role"] == "viewer"
    assert client.post(f"/api/auth/invite/{tok}", json={"email": good[0], "password": "pw12345678"}).status_code == 200
    # The link is sized to the batch and shows up with the others.
    links = client.get("/api/team/links", headers=admin["headers"]).json()["links"]
    assert any(l["note"] == "Emailed" and l["max_uses"] == 3 and l["use_count"] == 1 for l in links)


def test_emailed_invites_respect_the_domain_lock_and_roles(client, outbox):
    admin = signup(client, _email("dl"))
    r = client.post("/api/team/invite-emails", headers=admin["headers"],
                    json={"emails": ["pat@acme.com", "x@other.com"], "email_domain": "acme.com"})
    assert r.status_code == 200 and r.json()["invalid"] == ["x@other.com"]
    assert [m["to"] for m in outbox] == ["pat@acme.com"]
    mate = client.post(f"/api/auth/invite/{_token(outbox[0])}", json={"email": "pat@acme.com", "password": "pw12345678"})
    assert mate.status_code == 200
    h = {"Authorization": f"Bearer {mate.json()['token']}"}
    assert client.post("/api/team/invite-emails", headers=h, json={"emails": [_email("z")]}).status_code == 403


def test_invite_email_escapes_names(client, outbox):
    admin = signup(client, _email("esc"))
    client.put("/api/team/company", headers=admin["headers"], json={"name": "<b>Acme</b>"})
    client.post("/api/team/invite-emails", headers=admin["headers"], json={"emails": [_email("e")]})
    assert "<b>Acme</b>" not in outbox[0]["html"] and "&lt;b&gt;Acme&lt;/b&gt;" in outbox[0]["html"]


def test_resend_batches_by_100(monkeypatch):
    calls = []

    class Resp:
        status = 200
        def __enter__(self): return self
        def __exit__(self, *a): return False

    def fake_open(req, timeout=0):
        import json as _j
        calls.append(len(_j.loads(req.data)))
        assert req.headers["Authorization"] == "Bearer re_k"
        return Resp()
    monkeypatch.setenv("RESEND_API_KEY", "re_k")
    monkeypatch.setenv("EMAIL_FROM", "Arceo <team@arceoai.app>")
    monkeypatch.setattr(email_utils.urllib.request, "urlopen", fake_open)
    out = email_utils.send_many([{"to": f"p{i}@x.com", "subject": "Hi\nBcc: evil@x.com", "html": "<p>x</p>"} for i in range(230)])
    assert calls == [100, 100, 30] and all(out)
