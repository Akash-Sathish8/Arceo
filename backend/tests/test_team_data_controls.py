"""Phase 3 (2026-12-15): what IT asks for. Admins export everything and can
delete the whole company; nobody else can, and other companies are untouched."""

from __future__ import annotations

import csv
import io
import uuid

from db import get_db
from tests.prompt_helpers import signup


def _email(t: str) -> str:
    return f"{t}-{uuid.uuid4().hex[:8]}@example.com"


def _join(client, admin, role="editor"):
    tok = client.post("/api/team/links", headers=admin["headers"], json={"role": role}).json()["token"]
    r = client.post(f"/api/auth/invite/{tok}", json={"email": _email("m"), "password": "pw12345678", "name": "Mo"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _publish(client, h, title, body="Hi {{name}}"):
    pid = client.post("/api/prompts", headers=h, json={"title": title, "body": body}).json()["id"]
    r = client.post(f"/api/prompts/{pid}/publish", headers=h, json={"visibility": "org"})
    return pid, r.status_code


def test_admin_exports_everything_but_others_drafts(client):
    admin = signup(client, _email("ex"))
    mate = _join(client, admin)
    shared, code = _publish(client, mate, "Shared one")
    client.post("/api/prompts", headers=mate, json={"title": "Mate's draft", "body": "secret"})
    mine = client.post("/api/prompts", headers=admin["headers"], json={"title": "=HYPERLINK(\"x\")", "body": "x"}).json()["id"]
    r = client.get("/api/team/export", headers=admin["headers"])
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    data = r.json()
    titles = {p["title"] for p in data["prompts"]}
    assert code == 200 and "Shared one" in titles
    assert any(v["prompt_id"] == shared for v in data["prompt_versions"])
    assert "Mate's draft" not in titles and '=HYPERLINK("x")' in titles
    assert {p["email"] for p in data["people"]} >= {admin["email"]}
    c = client.get("/api/team/export?format=csv", headers=admin["headers"])
    rows = list(csv.DictReader(io.StringIO(c.text)))
    assert any(row["title"] == "'=HYPERLINK(\"x\")" for row in rows)   # can't run as a formula
    assert client.get("/api/team/export", headers=mate).status_code == 403


def test_admin_deletes_the_company_and_only_theirs(client):
    admin = signup(client, _email("del"))
    mate = _join(client, admin)
    client.post("/api/prompts", headers=mate, json={"title": "Gone", "body": "x"})
    other = signup(client, _email("keep"))
    kept = client.post("/api/prompts", headers=other["headers"], json={"title": "Kept", "body": "x"}).json()["id"]
    client.put("/api/team/company", headers=admin["headers"], json={"name": "Acme Legal"})
    assert client.post("/api/team/company/delete", headers=mate, json={"confirm": "Acme Legal"}).status_code == 403
    assert client.post("/api/team/company/delete", headers=admin["headers"], json={"confirm": "Acme"}).status_code == 400
    r = client.post("/api/team/company/delete", headers=admin["headers"], json={"confirm": " acme  legal "})
    assert r.status_code == 200, r.text
    with get_db() as conn:
        assert not conn.execute("SELECT 1 FROM organizations WHERE id = %s", (admin["org_id"],)).fetchone()
        assert not conn.execute("SELECT 1 FROM prompts WHERE org_id = %s", (admin["org_id"],)).fetchone()
        assert not conn.execute("SELECT 1 FROM users WHERE org_id = %s", (admin["org_id"],)).fetchone()
        assert conn.execute("SELECT 1 FROM prompts WHERE id = %s", (kept,)).fetchone()
        assert conn.execute("SELECT 1 FROM audit_log WHERE org_id = %s AND action = 'COMPANY_DELETED'",
                            (admin["org_id"],)).fetchone()
    assert client.get("/api/auth/me", headers=admin["headers"]).status_code == 401
    assert client.post("/api/auth/login", json={"email": admin["email"], "password": "pw12345678"}).status_code == 401
