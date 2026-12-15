"""Team-ready (2026-12-15): what a 25-200 person client team relies on.

Comparisons stay inside a company, a typo'd password never lands a customer in a
throwaway demo company, the demo purge removes everything a demo company owns,
admins can change roles (never leaving the company without an admin), join links
can be bigger, longer and locked to a domain, a whole office can join from one
IP, and removing someone ends their AI-app access for good.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

import pytest

from db import get_db
from prompts import qa
from tests.prompt_helpers import share_outside, signup


def _email(tag: str) -> str:
    return f"{tag}-{uuid.uuid4().hex[:8]}@example.com"


def _h(r) -> dict:
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _link(client, admin, **body) -> dict:
    r = client.post("/api/team/links", headers=admin["headers"], json={"role": "editor", **body})
    assert r.status_code == 200, r.text
    return r.json()


def _join(client, token, email, password="pw12345678"):
    return client.post(f"/api/auth/invite/{token}", json={"email": email, "password": password, "name": "P"})


# ── comparisons stay inside a company ────────────────────────────────────

BATTLE = {
    "title": "Best opener", "task": "Write an opener.", "model": "claude-haiku-4-5",
    "inputs": [{"label": "a", "values": {"product": "A CRM"}}],
}


@pytest.fixture()
def fake_model(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test-not-real")
    monkeypatch.setattr(qa, "call_model", lambda *a, **k: {"text": "ok", "input_tokens": 5, "output_tokens": 5,
                                                          "latency_ms": 1})


def test_another_company_cannot_see_or_touch_a_comparison(client, fake_model):
    a, b = signup(client, _email("cmp-a")), signup(client, _email("cmp-b"))
    bid = client.post("/api/battles", headers=a["headers"], json=BATTLE).json()["id"]
    assert bid in {x["id"] for x in client.get("/api/battles", headers=a["headers"]).json()["battles"]}
    assert bid not in {x["id"] for x in client.get("/api/battles", headers=b["headers"]).json()["battles"]}
    assert client.get(f"/api/battles/{bid}", headers=b["headers"]).status_code == 404
    assert client.get(f"/api/battles/{bid}/matchup", headers=b["headers"]).status_code == 404
    assert client.post(f"/api/battles/{bid}/entries", headers=b["headers"],
                       json={"body": "Pitch {{product}}"}).status_code == 404
    assert client.post(f"/api/battles/{bid}/votes", headers=b["headers"],
                       json={"entry_a": "x", "entry_b": "y", "input_index": 0, "winner": "tie"}).status_code == 404
    # Signed out: not while company A keeps to itself.
    assert client.get(f"/api/public/battles/{bid}").status_code == 404
    # One side sharing isn't enough; both sides sharing is.
    share_outside(a["org_id"])
    assert client.get(f"/api/battles/{bid}", headers=b["headers"]).status_code == 404
    share_outside(b["org_id"])
    assert client.get(f"/api/battles/{bid}", headers=b["headers"]).status_code == 200
    assert client.get(f"/api/public/battles/{bid}").status_code == 200


# ── wrong passwords and the demo purge ───────────────────────────────────

@pytest.fixture()
def open_login(monkeypatch):
    monkeypatch.setenv("ARCEO_OPEN_DEMO_LOGIN", "true")


def test_a_real_account_with_a_wrong_password_never_gets_a_demo_company(client, open_login):
    real = signup(client, _email("real"))
    with get_db() as conn:
        before = conn.execute("SELECT count(*) AS n FROM organizations").fetchone()["n"]
    r = client.post("/api/auth/login", json={"email": real["email"], "password": "typo-typo"})
    assert r.status_code == 401
    with get_db() as conn:
        assert conn.execute("SELECT count(*) AS n FROM organizations").fetchone()["n"] == before


def test_the_demo_marker_is_reserved(client):
    r = client.post("/api/auth/signup", json={"email": f"x+demo-{uuid.uuid4().hex[:8]}@acme.com",
                                              "password": "pw12345678"})
    assert r.status_code == 400
    admin = signup(client, _email("mk"))
    t = _link(client, admin)["token"]
    assert _join(client, t, f"y+demo-{uuid.uuid4().hex[:8]}@acme.com").status_code == 400


def test_the_purge_removes_a_demo_companys_prompts_and_keeps_real_ones(client, open_login):
    from jobs.purge_demo_orgs import purge_demo_orgs
    demo = client.post("/api/auth/login", json={"email": f"visitor-{uuid.uuid4().hex[:6]}", "password": "x"})
    demo_org, dh = demo.json()["user"]["org_id"], _h(demo)
    assert client.post("/api/prompts", headers=dh, json={"title": "Demo", "body": "Hi {{x}}"}).status_code == 200
    real = signup(client, _email("keep"))
    keep = client.post("/api/prompts", headers=real["headers"], json={"title": "Keep", "body": "Hi"}).json()["id"]
    with get_db() as conn:
        stale = (datetime.utcnow() - timedelta(days=8)).isoformat()
        conn.execute("UPDATE organizations SET created_at = %s WHERE id IN (%s, %s)", (stale, demo_org, real["org_id"]))
    out = purge_demo_orgs()
    assert out["failed"] == 0
    with get_db() as conn:
        assert not conn.execute("SELECT 1 FROM organizations WHERE id = %s", (demo_org,)).fetchone()
        assert not conn.execute("SELECT 1 FROM prompts WHERE org_id = %s", (demo_org,)).fetchone()
        assert conn.execute("SELECT 1 FROM prompts WHERE id = %s", (keep,)).fetchone()


# ── roles ────────────────────────────────────────────────────────────────

def test_admins_change_roles_and_a_company_always_keeps_an_admin(client):
    admin = signup(client, _email("role"))
    mate = _join(client, _link(client, admin)["token"], _email("mate"))
    mid = mate.json()["user"]["id"]
    # Only admins.
    assert client.put(f"/api/team/{mid}/role", headers=_h(mate), json={"role": "admin"}).status_code == 403
    # The last admin can't step down.
    me = client.get("/api/team", headers=admin["headers"]).json()["members"]
    my_id = next(m["id"] for m in me if m["is_self"])
    assert client.put(f"/api/team/{my_id}/role", headers=admin["headers"], json={"role": "viewer"}).status_code == 409
    # Promote, at once, without signing them out.
    assert client.put(f"/api/team/{mid}/role", headers=admin["headers"], json={"role": "admin"}).status_code == 200
    assert client.get("/api/team/links", headers=_h(mate)).status_code == 200
    # Now there are two admins, the first can step down.
    assert client.put(f"/api/team/{my_id}/role", headers=admin["headers"], json={"role": "viewer"}).status_code == 200
    assert client.get("/api/team/links", headers=admin["headers"]).status_code == 403
    # Another company's person isn't reachable.
    other = signup(client, _email("other"))
    assert client.put(f"/api/team/{mid}/role", headers=other["headers"], json={"role": "viewer"}).status_code == 404


# ── bigger links, domain lock, one office IP ─────────────────────────────

def test_links_can_be_bigger_longer_and_domain_locked(client):
    admin = signup(client, _email("big"))
    link = _link(client, admin, max_uses=250, days=30, email_domain="@Acme.COM")
    assert link["max_uses"] == 250 and link["email_domain"] == "acme.com"
    days = (datetime.fromisoformat(link["expires_at"]) - datetime.utcnow()).days
    assert 29 <= days <= 30
    assert client.get(f"/api/auth/invite/{link['token']}").json()["email_domain"] == "acme.com"
    assert _join(client, link["token"], _email("stranger")).status_code == 403
    assert _join(client, link["token"], f"pat-{uuid.uuid4().hex[:6]}@acme.com").status_code == 200
    # Only the offered sizes.
    assert client.post("/api/team/links", headers=admin["headers"], json={"role": "editor", "max_uses": 5000}).status_code == 422
    assert client.post("/api/team/links", headers=admin["headers"],
                       json={"role": "editor", "email_domain": "not a domain"}).status_code == 400


def test_a_whole_office_joins_from_one_ip(client, monkeypatch):
    import main
    # The normal sign-in budget is tiny; an office of 40 shares one address.
    monkeypatch.setattr(main, "RATE_LIMIT_AUTH_MAX", 3)
    admin = signup(client, _email("office"))
    token = _link(client, admin, max_uses=100)["token"]
    for i in range(40):
        r = _join(client, token, _email(f"o{i}"))
        assert r.status_code == 200, (i, r.text)
    # Guessing links still hits the tight per-IP budget.
    codes = [client.post(f"/api/auth/invite/not-a-real-{i}", json={"email": _email("g"), "password": "pw12345678"}).status_code
             for i in range(6)]
    assert 429 in codes


# ── removing someone ends their AI apps for good ─────────────────────────

def test_removing_someone_revokes_their_ai_app_keys(client):
    admin = signup(client, _email("rm"))
    mate = _join(client, _link(client, admin)["token"], _email("rmm"))
    mid = mate.json()["user"]["id"]
    key = client.post("/api/prompts/agent-tokens", headers=_h(mate), json={"label": "laptop"})
    assert key.status_code == 200, key.text
    assert client.post(f"/api/team/{mid}/revoke", headers=admin["headers"]).status_code == 200
    assert client.post(f"/api/team/{mid}/restore", headers=admin["headers"]).status_code == 200
    with get_db() as conn:
        live = conn.execute("SELECT count(*) AS n FROM prompt_agent_tokens WHERE user_id = %s AND revoked_at IS NULL",
                            (mid,)).fetchone()["n"]
    assert live == 0



def test_the_database_itself_hides_another_companys_comparisons(client, fake_model):
    """RLS (0021), observed as a NON-superuser (the suite's superuser bypasses RLS):
    with B's context set, even a bare SELECT can't read A's battle, entries or votes."""
    import psycopg
    from urllib.parse import urlsplit, urlunsplit
    from db import DATABASE_URL
    role, pw = "arceo_team_ready_rls", "team_ready_pw"
    with psycopg.connect(DATABASE_URL, autocommit=True) as admin:
        admin.execute(f"DROP ROLE IF EXISTS {role}")
        admin.execute(f"CREATE ROLE {role} LOGIN PASSWORD '{pw}'")
        admin.execute(f"GRANT SELECT ON ALL TABLES IN SCHEMA public TO {role}")
    p = urlsplit(DATABASE_URL)
    url = urlunsplit((p.scheme, f"{role}:{pw}@{p.hostname}:{p.port or 5432}", p.path, "", ""))
    try:
        a, b = signup(client, _email("rls-a")), signup(client, _email("rls-b"))
        bid = client.post("/api/battles", headers=a["headers"], json=BATTLE).json()["id"]
        assert client.post(f"/api/battles/{bid}/entries", headers=a["headers"],
                           json={"body": "Pitch {{product}}"}).status_code == 200

        def seen_by(org_id: str) -> tuple[bool, bool]:
            with psycopg.connect(url) as conn:
                conn.execute("SELECT set_config('app.current_org', %s, true)", (org_id,))
                battle = conn.execute("SELECT 1 FROM battles WHERE id = %s", (bid,)).fetchone() is not None
                entry = conn.execute("SELECT 1 FROM battle_entries WHERE battle_id = %s", (bid,)).fetchone() is not None
                return battle, entry

        assert seen_by(a["org_id"]) == (True, True)
        assert seen_by(b["org_id"]) == (False, False)
        share_outside(a["org_id"])
        assert seen_by(b["org_id"]) == (False, False)
        share_outside(b["org_id"])
        assert seen_by(b["org_id"]) == (True, True)
    finally:
        with psycopg.connect(DATABASE_URL, autocommit=True) as admin:
            admin.execute(f"DROP OWNED BY {role}")
            admin.execute(f"DROP ROLE IF EXISTS {role}")


def test_changing_your_password_keeps_you_signed_in_here_only(client):
    me = signup(client, _email("pw"))
    r = client.post("/api/auth/change-password", headers=me["headers"],
                    json={"current_password": "pw12345678", "new_password": "newpass-123"})
    assert r.status_code == 200, r.text
    assert client.get("/api/auth/me", headers=me["headers"]).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {r.json()['token']}"}).status_code == 200
