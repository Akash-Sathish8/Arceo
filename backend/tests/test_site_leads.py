"""The website's contact form stores every message (2026-12-15): demo requests
and security questions survive Vercel's short log retention."""

from __future__ import annotations

from db import get_db

LEAD = {"topic": "security", "name": "Ira", "email": "ira@corp.example", "company": "Corp",
        "message": "Questionnaire attached"}


def test_lead_needs_the_shared_secret(client, monkeypatch):
    monkeypatch.delenv("SITE_LEAD_SECRET", raising=False)
    assert client.post("/api/site/lead", json=LEAD).status_code == 503
    monkeypatch.setenv("SITE_LEAD_SECRET", "s3cret")
    assert client.post("/api/site/lead", json=LEAD).status_code == 401
    assert client.post("/api/site/lead", json=LEAD, headers={"X-Site-Secret": "nope"}).status_code == 401
    assert client.post("/api/site/lead", json={**LEAD, "topic": "x"},
                       headers={"X-Site-Secret": "s3cret"}).status_code == 422


def test_lead_is_stored_and_no_company_can_read_it(client, monkeypatch):
    monkeypatch.setenv("SITE_LEAD_SECRET", "s3cret")
    r = client.post("/api/site/lead", json=LEAD, headers={"X-Site-Secret": "s3cret"})
    assert r.status_code == 200, r.text
    lead_id = r.json()["id"]
    with get_db() as conn:
        row = conn.execute("SELECT * FROM site_leads WHERE id = %s", (lead_id,)).fetchone()
    assert row["topic"] == "security" and row["email"] == "ira@corp.example"
    # RLS as a NON-superuser (the suite's superuser bypasses RLS): a company context sees none.
    import psycopg
    from urllib.parse import urlsplit, urlunsplit
    from db import DATABASE_URL
    role, pw = "arceo_site_leads_rls", "site_leads_pw"
    with psycopg.connect(DATABASE_URL, autocommit=True) as admin:
        admin.execute(f"DROP ROLE IF EXISTS {role}")
        admin.execute(f"CREATE ROLE {role} LOGIN PASSWORD '{pw}'")
        admin.execute(f"GRANT SELECT ON site_leads TO {role}")
    p = urlsplit(DATABASE_URL)
    url = urlunsplit((p.scheme, f"{role}:{pw}@{p.hostname}:{p.port or 5432}", p.path, "", ""))
    try:
        def seen_by(org: str) -> bool:
            with psycopg.connect(url) as conn:
                conn.execute("SELECT set_config('app.current_org', %s, true)", (org,))
                return conn.execute("SELECT 1 FROM site_leads WHERE id = %s", (lead_id,)).fetchone() is not None
        assert seen_by("system") is True
        assert seen_by("some-company") is False
    finally:
        with psycopg.connect(DATABASE_URL, autocommit=True) as admin:
            admin.execute(f"DROP OWNED BY {role}")
            admin.execute(f"DROP ROLE IF EXISTS {role}")
