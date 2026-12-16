"""Groups inside a company (0023): who sees a prompt shared with a group.

The rule (prompts/store.py, prompt_rule / can_see_prompt / hidden_prompt_ids):
a group prompt shows to the group's members, its author and its company's
admins; nobody else. There's no API for groups yet, so these tests make the
group, its members and the group prompt straight in the database, then read
through the real endpoints."""

from __future__ import annotations

import uuid
from datetime import datetime

import db
from db import get_db
from prompts import store
from tests.prompt_helpers import signup


def _email(tag: str) -> str:
    return f"{tag}-{uuid.uuid4().hex[:8]}@example.com"


def _join(client, admin, tag: str) -> dict:
    """A teammate (editor) in the admin's company, signed in."""
    token = client.post("/api/team/links", headers=admin["headers"], json={"role": "editor"}).json()["token"]
    email = _email(tag)
    r = client.post(f"/api/auth/invite/{token}", json={"email": email, "password": "pw12345678", "name": tag})
    assert r.status_code == 200, r.text
    return {"email": email, "headers": {"Authorization": f"Bearer {r.json()['token']}"}, "org_id": admin["org_id"]}


def _uid(person: dict) -> str:
    with get_db() as conn:
        return conn.execute("SELECT id FROM users WHERE email = %s", (person["email"],)).fetchone()["id"]


def _group(org_id: str, name: str, *members: dict) -> str:
    gid = f"grp_{uuid.uuid4().hex[:12]}"
    now = datetime.utcnow().isoformat()
    with get_db() as conn:
        conn.execute("INSERT INTO prompt_groups (id, org_id, name, created_by, created_at) VALUES (%s, %s, %s, 'test', %s)",
                     (gid, org_id, name, now))
        for m in members:
            conn.execute("INSERT INTO prompt_group_members (group_id, user_id, org_id, added_at) VALUES (%s, %s, %s, %s)",
                         (gid, _uid(m), org_id, now))
    return gid


def _group_prompt(client, author: dict, group_id) -> str:
    """A prompt the author wrote and shared with the company, then narrowed to one group."""
    pid = client.post("/api/prompts", headers=author["headers"],
                      json={"title": f"Pricing floor {uuid.uuid4().hex[:6]}", "body": "Our floor for {{deal}} is..."}).json()["id"]
    assert client.post(f"/api/prompts/{pid}/publish", headers=author["headers"], json={"visibility": "org"}).status_code == 200
    with get_db() as conn:
        conn.execute("UPDATE prompts SET visibility = 'group', group_id = %s WHERE id = %s", (group_id, pid))
    return pid


def _sees(client, person: dict, pid: str) -> bool:
    """Whether the person finds the prompt both in their library and by opening it."""
    listed = pid in {p["id"] for p in client.get("/api/prompts?scope=mine", headers=person["headers"]).json()["prompts"]}
    opened = client.get(f"/api/prompts/{pid}", headers=person["headers"]).status_code == 200
    assert listed == opened, f"list says {listed}, open says {opened}"
    return listed


def _hidden_for(person: dict) -> frozenset:
    user_tok, org_tok = db.current_user.set(_uid(person)), db.current_org.set(person["org_id"])
    try:
        with get_db() as conn:
            return store.hidden_prompt_ids(conn, person["org_id"])
    finally:
        db.current_user.reset(user_tok)
        db.current_org.reset(org_tok)


def test_a_group_prompt_shows_to_members_the_author_and_admins_only(client):
    admin = signup(client, _email("grp-admin"))
    alice, bob, carol = (_join(client, admin, t) for t in ("alice", "bob", "carol"))
    sales = _group(admin["org_id"], "Sales", alice)

    by_alice = _group_prompt(client, alice, sales)
    assert _sees(client, alice, by_alice)          # member (and author)
    assert _sees(client, admin, by_alice)          # admin, not a member
    assert not _sees(client, bob, by_alice)        # same company, not in Sales
    assert by_alice in _hidden_for(bob) and by_alice not in _hidden_for(alice)

    # Carol shares with Sales without being in it: it's still her prompt.
    by_carol = _group_prompt(client, carol, sales)
    assert _sees(client, carol, by_carol) and _sees(client, alice, by_carol)
    assert not _sees(client, bob, by_carol)


def test_an_ordinary_company_prompt_is_unchanged(client):
    admin = signup(client, _email("grp-org"))
    alice, bob = _join(client, admin, "alice"), _join(client, admin, "bob")
    pid = client.post("/api/prompts", headers=alice["headers"], json={"title": "Weekly update", "body": "Write it."}).json()["id"]
    assert client.post(f"/api/prompts/{pid}/publish", headers=alice["headers"], json={"visibility": "org"}).status_code == 200
    assert _sees(client, bob, pid) and pid not in _hidden_for(bob)


def test_a_group_prompt_with_no_group_fails_closed(client):
    """A NULL group_id (never set, or its group deleted) must hide the prompt, not
    leak it: NOT of a NULL test is still NULL, so the rule has to say FALSE."""
    admin = signup(client, _email("grp-null"))
    alice, bob = _join(client, admin, "alice"), _join(client, admin, "bob")
    pid = _group_prompt(client, alice, None)
    assert _sees(client, alice, pid)               # the author
    assert _sees(client, admin, pid)               # the admin
    assert not _sees(client, bob, pid)
    assert pid in _hidden_for(bob)


def test_another_companys_admin_and_members_see_nothing(client):
    a_admin, b_admin = signup(client, _email("grp-a")), signup(client, _email("grp-b"))
    alice = _join(client, a_admin, "alice")
    pid = _group_prompt(client, alice, _group(a_admin["org_id"], "Legal", alice))
    assert not _sees(client, b_admin, pid)


def test_leaving_a_group_hides_its_prompts_at_once(client):
    admin = signup(client, _email("grp-leave"))
    alice, bob = _join(client, admin, "alice"), _join(client, admin, "bob")
    sales = _group(admin["org_id"], "Sales", alice, bob)
    pid = _group_prompt(client, alice, sales)
    assert _sees(client, bob, pid)
    with get_db() as conn:
        conn.execute("DELETE FROM prompt_group_members WHERE group_id = %s AND user_id = %s", (sales, _uid(bob)))
    assert not _sees(client, bob, pid)
