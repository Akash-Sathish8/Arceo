"""Groups inside a company, through the API (0023): admins make groups and
choose who's in them; people share prompts with a group; members see their
groups. The read rule itself is tested in test_prompt_groups.py."""

from __future__ import annotations

import uuid

from db import get_db
from tests.prompt_helpers import signup
from tests.test_prompt_groups import _email, _join, _sees, _uid


def _new_group(client, admin, name: str) -> dict:
    r = client.post("/api/team/groups", headers=admin["headers"], json={"name": name})
    assert r.status_code == 200, r.text
    return r.json()


def _set_members(client, admin, gid: str, *people) -> dict:
    r = client.put(f"/api/team/groups/{gid}/members", headers=admin["headers"],
                   json={"user_ids": [_uid(p) for p in people]})
    assert r.status_code == 200, r.text
    return r.json()


def _draft(client, author) -> str:
    r = client.post("/api/prompts", headers=author["headers"], json={"title": f"Deal desk {uuid.uuid4().hex[:6]}", "body": "Floor for {{deal}}."})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def _share(client, person, pid: str, visibility: str, group_id=None):
    body = {"visibility": visibility, **({"group_id": group_id} if group_id is not None else {})}
    return client.post(f"/api/prompts/{pid}/publish", headers=person["headers"], json=body)


# ── making groups ───────────────────────────────────────────────────────────

def test_admin_makes_renames_and_fills_a_group(client):
    admin = signup(client, _email("ga-admin"))
    alice = _join(client, admin, "alice")
    g = _new_group(client, admin, "  Sales  team ")
    assert g["name"] == "Sales team" and g["members"] == [] and g["prompt_count"] == 0

    g = _set_members(client, admin, g["id"], alice)
    assert [m["name"] for m in g["members"]] == ["alice"]

    r = client.patch(f"/api/team/groups/{g['id']}", headers=admin["headers"], json={"name": "Sales"})
    assert r.status_code == 200 and r.json()["name"] == "Sales"


def test_names_are_unique_ignoring_case_and_spaces(client):
    admin = signup(client, _email("ga-dup"))
    _new_group(client, admin, "Sales")
    r = client.post("/api/team/groups", headers=admin["headers"], json={"name": " sales "})
    assert r.status_code == 409
    other = _new_group(client, admin, "Support")
    r = client.patch(f"/api/team/groups/{other['id']}", headers=admin["headers"], json={"name": "SALES"})
    assert r.status_code == 409
    assert client.post("/api/team/groups", headers=admin["headers"], json={"name": "   "}).status_code == 400


def test_only_admins_change_groups(client, roles):
    gid = _new_group(client, roles["admin"], "Legal")["id"]
    for who in ("editor", "viewer"):
        h = roles[who]["headers"]
        assert client.post("/api/team/groups", headers=h, json={"name": "Mine"}).status_code == 403
        assert client.patch(f"/api/team/groups/{gid}", headers=h, json={"name": "X"}).status_code == 403
        assert client.put(f"/api/team/groups/{gid}/members", headers=h, json={"user_ids": []}).status_code == 403
        assert client.delete(f"/api/team/groups/{gid}", headers=h).status_code == 403


def test_members_must_be_on_this_team(client, two_orgs):
    a, b = two_orgs["org_a"], two_orgs["org_b"]
    gid = _new_group(client, a, "Sales")["id"]
    r = client.put(f"/api/team/groups/{gid}/members", headers=a["headers"], json={"user_ids": [_uid(b)]})
    assert r.status_code == 400
    # And one company can't touch another's group at all.
    assert client.patch(f"/api/team/groups/{gid}", headers=b["headers"], json={"name": "Mine"}).status_code == 404
    assert client.delete(f"/api/team/groups/{gid}", headers=b["headers"]).status_code == 404


# ── who sees which groups ───────────────────────────────────────────────────

def test_admins_see_every_group_members_see_their_own(client):
    admin = signup(client, _email("ga-list"))
    alice, bob, carol = (_join(client, admin, t) for t in ("alice", "bob", "carol"))
    sales = _new_group(client, admin, "Sales")
    support = _new_group(client, admin, "Support")
    _set_members(client, admin, sales["id"], alice, bob)
    _set_members(client, admin, support["id"], bob)

    def names(person):
        r = client.get("/api/team/groups", headers=person["headers"])
        assert r.status_code == 200, r.text
        return {g["name"]: [m["name"] for m in g["members"]] for g in r.json()["groups"]}

    assert set(names(admin)) == {"Sales", "Support"}
    assert names(alice) == {"Sales": ["alice", "bob"]}     # her group, and who else is in it
    assert set(names(bob)) == {"Sales", "Support"}
    assert names(carol) == {}                               # in no group: sees none


def test_another_company_sees_none_of_our_groups(client, two_orgs):
    a, b = two_orgs["org_a"], two_orgs["org_b"]
    _new_group(client, a, "Sales")
    assert client.get("/api/team/groups", headers=b["headers"]).json()["groups"] == []


# ── sharing with a group ────────────────────────────────────────────────────

def test_a_member_shares_with_their_group_and_only_it_sees(client):
    admin = signup(client, _email("ga-share"))
    alice, bob = _join(client, admin, "alice"), _join(client, admin, "bob")
    sales = _new_group(client, admin, "Sales")
    _set_members(client, admin, sales["id"], alice)

    pid = _draft(client, alice)
    r = _share(client, alice, pid, "group", sales["id"])
    assert r.status_code == 200, r.text
    assert r.json()["visibility"] == "group" and r.json()["group_id"] == sales["id"]
    assert _sees(client, alice, pid) and _sees(client, admin, pid)
    assert not _sees(client, bob, pid)

    listed = {p["id"]: p for p in client.get("/api/prompts?scope=mine", headers=alice["headers"]).json()["prompts"]}
    assert listed[pid]["group_id"] == sales["id"]           # the library card can show the group
    assert client.get("/api/team/groups", headers=admin["headers"]).json()["groups"][0]["prompt_count"] == 1


def test_editors_share_only_with_groups_they_are_in_admins_with_any(client):
    admin = signup(client, _email("ga-who"))
    alice = _join(client, admin, "alice")
    sales = _new_group(client, admin, "Sales")                # alice isn't in it
    pid = _draft(client, alice)
    assert _share(client, alice, pid, "group", sales["id"]).status_code == 403
    admin_pid = _draft(client, admin)
    assert _share(client, admin, admin_pid, "group", sales["id"]).status_code == 200


def test_sharing_needs_a_real_group_of_this_company(client, two_orgs):
    a, b = two_orgs["org_a"], two_orgs["org_b"]
    theirs = _new_group(client, b, "Sales")
    pid = _draft(client, a)
    assert _share(client, a, pid, "group").status_code == 400                  # no group picked
    assert _share(client, a, pid, "group", "grp_nope").status_code == 404
    assert _share(client, a, pid, "group", theirs["id"]).status_code == 404    # another company's


def test_sharing_wider_or_stopping_takes_it_out_of_the_group(client):
    admin = signup(client, _email("ga-move"))
    alice, bob = _join(client, admin, "alice"), _join(client, admin, "bob")
    sales = _new_group(client, admin, "Sales")
    _set_members(client, admin, sales["id"], alice)
    pid = _draft(client, alice)
    assert _share(client, alice, pid, "group", sales["id"]).status_code == 200

    r = _share(client, alice, pid, "org")
    assert r.status_code == 200 and r.json()["group_id"] is None
    assert _sees(client, bob, pid)

    assert _share(client, alice, pid, "group", sales["id"]).status_code == 200
    r = client.post(f"/api/prompts/{pid}/unpublish", headers=alice["headers"])
    assert r.status_code == 200 and r.json()["group_id"] is None


# ── deleting a group ────────────────────────────────────────────────────────

def test_deleting_a_group_turns_its_prompts_back_into_drafts(client):
    admin = signup(client, _email("ga-del"))
    alice, bob = _join(client, admin, "alice"), _join(client, admin, "bob")
    sales = _new_group(client, admin, "Sales")
    _set_members(client, admin, sales["id"], alice, bob)
    pid = _draft(client, alice)
    assert _share(client, alice, pid, "group", sales["id"]).status_code == 200
    assert _sees(client, bob, pid)

    r = client.delete(f"/api/team/groups/{sales['id']}", headers=admin["headers"])
    assert r.status_code == 200 and r.json()["prompts_unshared"] == 1
    assert _sees(client, alice, pid)               # still the author's, as a draft
    assert not _sees(client, bob, pid)             # no longer shared with anyone
    with get_db() as conn:
        row = conn.execute("SELECT status, visibility, group_id FROM prompts WHERE id = %s", (pid,)).fetchone()
        left = conn.execute("SELECT COUNT(*) AS n FROM prompt_group_members WHERE group_id = %s",
                            (sales["id"],)).fetchone()["n"]
    assert (row["status"], row["visibility"], row["group_id"]) == ("draft", "private", None)
    assert left == 0
    assert client.get("/api/team/groups", headers=admin["headers"]).json()["groups"] == []


def test_removed_people_drop_out_of_the_member_list(client):
    admin = signup(client, _email("ga-gone"))
    alice, bob = _join(client, admin, "alice"), _join(client, admin, "bob")
    sales = _new_group(client, admin, "Sales")
    _set_members(client, admin, sales["id"], alice, bob)
    assert client.post(f"/api/team/{_uid(bob)}/revoke", headers=admin["headers"]).status_code == 200
    g = client.get("/api/team/groups", headers=admin["headers"]).json()["groups"][0]
    assert [m["name"] for m in g["members"]] == ["alice"]
