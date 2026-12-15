"""Teams for Prompts (2026-12-14): join links, moving a solo account in, reset links,
the "share outside the company" switch, and starter packs."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

from db import get_db
from tests.prompt_helpers import share_outside, signup


def _email(tag: str) -> str:
    return f"{tag}-{uuid.uuid4().hex[:8]}@example.com"


def _link(client, admin, role="editor") -> str:
    r = client.post("/api/team/links", headers=admin["headers"], json={"role": role})
    assert r.status_code == 200, r.text
    return r.json()["token"]


def _join(client, token, email=None, password="pw12345678", headers=None, **extra):
    body = {"email": email, "password": password, "name": "New Person", **extra}
    return client.post(f"/api/auth/invite/{token}", json=body, headers=headers or {})


def _h(r) -> dict:
    return {"Authorization": f"Bearer {r.json()['token']}"}


def _prompt(client, who, title="Weekly update", visibility=None) -> str:
    pid = client.post("/api/prompts", headers=who["headers"],
                      json={"title": f"{title} {uuid.uuid4().hex[:6]}", "body": "Write the weekly update for {{team}}."}).json()["id"]
    if visibility:
        r = client.post(f"/api/prompts/{pid}/publish", headers=who["headers"], json={"visibility": visibility})
        assert r.status_code == 200, r.text
    return pid


# ── joining ──────────────────────────────────────────────────────────────

def test_a_join_link_brings_someone_into_the_team_with_its_role(client):
    admin = signup(client, _email("adm"))
    shared = _prompt(client, admin, visibility="org")
    token = _link(client, admin, "editor")
    info = client.get(f"/api/auth/invite/{token}").json()
    assert info["kind"] == "join" and info["role"] == "editor" and info["company"]
    r = _join(client, token, _email("new"))
    assert r.status_code == 200, r.text
    assert r.json()["user"]["role"] == "editor" and r.json()["user"]["org_id"] == admin["org_id"]
    ids = {p["id"] for p in client.get("/api/prompts", headers=_h(r)).json()["prompts"]}
    assert shared in ids
    # A viewer link makes a viewer.
    v = _join(client, _link(client, admin, "viewer"), _email("view"))
    assert v.json()["user"]["role"] == "viewer"


def test_only_admins_make_links_and_links_never_make_admins(client):
    admin = signup(client, _email("adm2"))
    mate = _join(client, _link(client, admin), _email("ed"))
    assert client.post("/api/team/links", headers=_h(mate), json={"role": "viewer"}).status_code == 403
    assert client.post("/api/team/links", headers=admin["headers"], json={"role": "admin"}).status_code == 422


def test_dead_links_refuse(client):
    admin = signup(client, _email("dead"))
    # revoked
    t = _link(client, admin)
    lid = client.get("/api/team/links", headers=admin["headers"]).json()["links"][0]["id"]
    assert client.post(f"/api/team/links/{lid}/revoke", headers=admin["headers"]).status_code == 200
    assert client.get(f"/api/auth/invite/{t}").status_code == 410
    assert _join(client, t, _email("x")).status_code == 410
    # expired
    t2 = _link(client, admin)
    with get_db() as conn:
        conn.execute("UPDATE team_invites SET expires_at = %s WHERE org_id = %s AND revoked_at IS NULL",
                     ((datetime.utcnow() - timedelta(minutes=1)).isoformat(), admin["org_id"]))
    assert _join(client, t2, _email("y")).status_code == 410
    # used up
    t3 = _link(client, admin)
    with get_db() as conn:
        conn.execute("UPDATE team_invites SET use_count = max_uses WHERE org_id = %s AND revoked_at IS NULL "
                     "AND expires_at > %s", (admin["org_id"], datetime.utcnow().isoformat()))
    assert _join(client, t3, _email("z")).status_code == 410
    # unknown
    assert client.get("/api/auth/invite/not-a-real-token").status_code == 404


def test_another_companys_admin_cannot_touch_your_links(client):
    a = signup(client, _email("a"))
    b = signup(client, _email("b"))
    _link(client, a)
    lid = client.get("/api/team/links", headers=a["headers"]).json()["links"][0]["id"]
    assert client.post(f"/api/team/links/{lid}/revoke", headers=b["headers"]).status_code == 404
    assert lid not in {l["id"] for l in client.get("/api/team/links", headers=b["headers"]).json()["links"]}


def test_joining_with_an_email_that_has_an_account_says_how_to_move_it(client):
    admin = signup(client, _email("adm3"))
    solo = signup(client, _email("solo"))
    r = _join(client, _link(client, admin), solo["email"])
    assert r.status_code == 409 and "Sign in" in r.json()["detail"]


def test_a_solo_account_moves_in_with_its_prompts_and_its_ai_apps_signed_out(client):
    admin = signup(client, _email("adm4"))
    solo = signup(client, _email("solo2"))
    mine = _prompt(client, solo, "My own")
    token = _link(client, admin)
    info = client.get(f"/api/auth/invite/{token}", headers=solo["headers"]).json()
    assert info["signed_in_as"] == solo["email"] and info["can_move"] is True
    r = client.post(f"/api/auth/invite/{token}", json={"move": True}, headers=solo["headers"])
    assert r.status_code == 200, r.text
    assert r.json()["user"]["org_id"] == admin["org_id"] and r.json()["user"]["role"] == "editor"
    # Old session is over; the new one sees their prompt, still private to them.
    assert client.get("/api/prompts", headers=solo["headers"]).status_code == 401
    assert client.get(f"/api/prompts/{mine}", headers=_h(r)).status_code == 200
    assert client.get(f"/api/prompts/{mine}", headers=admin["headers"]).status_code == 404


def test_an_account_with_teammates_cannot_be_moved(client):
    admin = signup(client, _email("adm5"))
    other = signup(client, _email("other"))
    _join(client, _link(client, other), _email("mate"))      # other's company now has two people
    token = _link(client, admin)
    assert client.get(f"/api/auth/invite/{token}", headers=other["headers"]).json()["can_move"] is False
    r = client.post(f"/api/auth/invite/{token}", json={"move": True}, headers=other["headers"])
    assert r.status_code == 409
    assert client.get("/api/prompts", headers=other["headers"]).status_code == 200   # untouched


def test_a_reset_link_sets_a_new_password_and_ends_old_sessions(client):
    admin = signup(client, _email("adm6"))
    joined = _join(client, _link(client, admin), _email("forgot"))
    uid, email = joined.json()["user"]["id"], joined.json()["user"]["email"]
    r = client.post(f"/api/team/{uid}/reset-link", headers=admin["headers"])
    assert r.status_code == 200 and r.json()["email"] == email
    token = r.json()["token"]
    assert client.get(f"/api/auth/invite/{token}").json()["kind"] == "reset"
    assert client.post(f"/api/auth/invite/{token}", json={"password": "short"}).status_code == 400
    done = client.post(f"/api/auth/invite/{token}", json={"password": "brand-new-pass"})
    assert done.status_code == 200
    assert client.get("/api/prompts", headers=_h(joined)).status_code == 401          # old session ended
    assert client.get("/api/prompts", headers=_h(done)).status_code == 200
    assert client.post("/api/auth/login", json={"email": email, "password": "brand-new-pass", "strict": True}).status_code == 200
    assert client.post(f"/api/auth/invite/{token}", json={"password": "another-pass"}).status_code == 410  # one use
    # Another company's admin can't make one for this person.
    other = signup(client, _email("oth"))
    assert client.post(f"/api/team/{uid}/reset-link", headers=other["headers"]).status_code == 404


def test_strict_sign_in_never_opens_a_demo_company(client, monkeypatch):
    monkeypatch.setenv("ARCEO_OPEN_DEMO_LOGIN", "true")
    me = signup(client, _email("strict"))
    assert client.post("/api/auth/login", json={"email": me["email"], "password": "wrong-password", "strict": True}).status_code == 401
    assert client.post("/api/auth/login", json={"email": _email("nobody"), "password": "whatever1", "strict": True}).status_code == 401


# ── sharing outside the company ──────────────────────────────────────────

def test_sharing_outside_is_off_by_default_and_hides_other_companies(client):
    a = signup(client, _email("pa"))
    b = signup(client, _email("pb"))
    assert client.post(f"/api/prompts/{_prompt(client, a)}/publish", headers=a["headers"],
                       json={"visibility": "public"}).status_code == 403
    share_outside(a["org_id"])
    pub = _prompt(client, a, "Quarterly board memo", visibility="public")
    # b has the switch off: nothing of a's anywhere.
    assert pub not in {p["id"] for p in client.get("/api/prompts", headers=b["headers"]).json()["prompts"]}
    assert client.get("/api/prompts", headers=b["headers"], params={"scope": "public"}).json()["prompts"] == []
    assert client.get(f"/api/prompts/{pub}", headers=b["headers"]).status_code == 404
    assert pub not in client.get("/api/prompts", headers=b["headers"], params={"q": "board memo"}).text
    # b turns it on: now it shows.
    assert client.put("/api/team/sharing", headers=b["headers"], json={"community": True}).status_code == 200
    assert client.get(f"/api/prompts/{pub}", headers=b["headers"]).status_code == 200
    assert client.get("/api/workspace", headers=b["headers"]).json()["community"] is True


def test_turning_sharing_off_brings_public_prompts_back_to_the_team(client):
    a = signup(client, _email("off"))
    share_outside(a["org_id"])
    pub = _prompt(client, a, visibility="public")
    r = client.put("/api/team/sharing", headers=a["headers"], json={"community": False})
    assert r.status_code == 200 and r.json()["now_team_only"] >= 1
    got = client.get(f"/api/prompts/{pub}", headers=a["headers"]).json()
    assert got["visibility"] == "org"
    assert client.get(f"/api/public/prompts/{pub}").status_code == 404


def test_only_admins_flip_the_switch(client):
    admin = signup(client, _email("sw"))
    mate = _join(client, _link(client, admin), _email("swm"))
    assert client.put("/api/team/sharing", headers=_h(mate), json={"community": True}).status_code == 403


def test_the_ai_app_search_respects_the_switch(client):
    from prompts import similarity
    a = signup(client, _email("ma"))
    b = signup(client, _email("mb"))
    share_outside(a["org_id"])
    pub = _prompt(client, a, "Escalation reply to an angry customer", visibility="public")
    similarity.invalidate()
    assert pub not in similarity.search("angry customer escalation reply", b["org_id"])
    share_outside(b["org_id"])
    similarity.invalidate()
    assert pub in similarity.search("angry customer escalation reply", b["org_id"])


# ── starter packs ────────────────────────────────────────────────────────

def _starter_org() -> list[str]:
    """Two hidden starter prompts in the library company, like production after 2026-12-14."""
    ids = []
    with get_db() as conn:
        conn.execute("INSERT INTO organizations (id, name, created_at) VALUES ('arceo-library', 'Arceo Library', %s) "
                     "ON CONFLICT (id) DO NOTHING", (datetime.utcnow().isoformat(),))
        for t, uc in (("Reply to an upset customer", "Customer support"), ("Sum up a long email", "Email & messages")):
            pid = f"pr_st{uuid.uuid4().hex[:12]}"
            conn.execute("INSERT INTO prompts (id, org_id, author_name, title, description, use_case, body, visibility, "
                         "status, created_at, updated_at) VALUES (%s, 'arceo-library', 'Arceo Library', %s, 'One line', %s, "
                         "'Help me with {{thing}}.', 'private', 'draft', %s, %s)",
                         (pid, t, uc, datetime.utcnow().isoformat(), datetime.utcnow().isoformat()))
            ids.append(pid)
    return ids


def test_starter_packs_copy_in_as_your_drafts_and_stay_hidden_otherwise(client):
    ids = _starter_org()
    me = signup(client, _email("st"))
    groups = client.get("/api/prompts/starters", headers=me["headers"]).json()["groups"]
    listed = {p["id"] for g in groups for p in g["prompts"]}
    assert set(ids) <= listed and all("body" not in p for g in groups for p in g["prompts"])
    # Never readable directly, never in the library.
    assert client.get(f"/api/prompts/{ids[0]}", headers=me["headers"]).status_code == 404
    assert not set(ids) & {p["id"] for p in client.get("/api/prompts", headers=me["headers"]).json()["prompts"]}
    r = client.post("/api/prompts/starters/add", headers=me["headers"], json={"ids": [ids[0], ids[0], ids[1]]})
    assert r.status_code == 200 and len(r.json()["ids"]) == 2
    copy = client.get(f"/api/prompts/{r.json()['ids'][0]}", headers=me["headers"]).json()
    assert copy["owned"] and copy["status"] == "draft" and "(fork)" not in copy["title"]
    # A viewer can't add.
    viewer = _join(client, _link(client, me, "viewer"), _email("stv"))
    assert client.post("/api/prompts/starters/add", headers=_h(viewer), json={"ids": [ids[1]]}).status_code == 403


def test_the_company_name_on_invites(client):
    me = signup(client, f"solo-{uuid.uuid4().hex[:8]}@gmail.com")
    token = _link(client, me)
    assert "gmail.com" not in client.get(f"/api/auth/invite/{token}").json()["company"]   # a mailbox isn't a company
    assert client.put("/api/team/company", headers=me["headers"], json={"name": "  Acme   Bakery "}).json()["name"] == "Acme Bakery"
    assert client.get(f"/api/auth/invite/{token}").json()["company"] == "Acme Bakery"
    work = signup(client, _email("work"))
    assert client.get("/api/team/company", headers=work["headers"]).json()["name"] == "example.com"
    mate = _join(client, _link(client, work), _email("m"))
    assert client.put("/api/team/company", headers=_h(mate), json={"name": "Hijack"}).status_code == 403
