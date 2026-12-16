"""One account per email address, whatever its case or stray spaces.

Sign-in matches emails case-insensitively, so signup and team invites must too:
otherwise "Bob@Acme.com" and "bob@acme.com" become two accounts and sign-in
picks one of them.
"""

from __future__ import annotations

import uuid


def _email() -> str:
    return f"case-{uuid.uuid4().hex[:8]}@arceo-qa.test"


def test_signup_stores_trimmed_lowercase_email(client):
    email = _email()
    r = client.post("/api/auth/signup", json={"email": f"  {email.upper()} ", "password": "pw12345678"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["email"] == email
    r = client.post("/api/auth/login", json={"email": email, "password": "pw12345678", "strict": True})
    assert r.status_code == 200, r.text


def test_signup_refuses_same_email_in_other_case(client):
    email = _email()
    assert client.post("/api/auth/signup", json={"email": email, "password": "pw12345678"}).status_code == 200
    r = client.post("/api/auth/signup", json={"email": email.upper(), "password": "pw12345678"})
    assert r.status_code == 409


def test_invite_refuses_existing_email_in_other_case(client):
    admin = _email()
    r = client.post("/api/auth/signup", json={"email": admin, "password": "pw12345678"})
    headers = {"Authorization": f"Bearer {r.json()['token']}"}
    other = _email()
    assert client.post("/api/auth/signup", json={"email": other, "password": "pw12345678"}).status_code == 200
    r = client.post("/api/team/invite", headers=headers,
                    json={"email": other.upper(), "password": "pw12345678", "role": "viewer"})
    assert r.status_code == 409
