"""Regressions found in the 2026-12-14 full test run of Arceo Prompts."""

from __future__ import annotations

import pytest

import uuid
from datetime import datetime

from auth import create_token, hash_password
from db import get_db
from tests.prompt_helpers import signup

# Written for the public library: both companies share outside (see conftest.community_everywhere).
pytestmark = pytest.mark.usefixtures("community_everywhere")



def _email(tag: str) -> str:
    return f"{tag}-{uuid.uuid4().hex[:8]}@example.com"


def _teammate(org_id: str, role: str = "editor") -> dict:
    uid, email = uuid.uuid4().hex[:12], _email("mate")
    with get_db() as conn:
        conn.execute("INSERT INTO users (id, email, password_hash, name, role, org_id, created_at) "
                     "VALUES (%s, %s, %s, 'Mate', %s, %s, %s)",
                     (uid, email, hash_password("pw12345678"), role, org_id, datetime.utcnow().isoformat()))
    return {"id": uid, "headers": {"Authorization": f"Bearer {create_token(uid, email, role, org_id)}"}}


def _draft(client, who: dict, title: str = "Private plan") -> str:
    r = client.post("/api/prompts", headers=who["headers"],
                    json={"title": f"{title} {uuid.uuid4().hex[:6]}", "body": "Write the private plan for next year."})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def test_a_teammate_cannot_delete_a_draft_they_cannot_see(client):
    me = signup(client, _email("del"))
    pid = _draft(client, me)
    mate = _teammate(me["org_id"])
    assert client.delete(f"/api/prompts/{pid}", headers=mate["headers"]).status_code == 404
    assert client.get(f"/api/prompts/{pid}", headers=me["headers"]).status_code == 200
    assert client.delete(f"/api/prompts/{pid}", headers=me["headers"]).status_code == 200


# ── every route that takes an id, called by someone who must not reach it ──

def _id_routes(prefixes: tuple[str, ...]) -> list[tuple[str, str]]:
    import main
    out = []
    for r in main.app.routes:
        path = getattr(r, "path", "")
        if not path.startswith(prefixes) or "{" not in path:
            continue
        for m in sorted(getattr(r, "methods", None) or []):
            if m not in ("HEAD", "OPTIONS"):
                out.append((m, path))
    return out


def _call(client, method, path, headers):
    body = {"title": "x", "body": "Write hello.", "visibility": "org", "values": {"a": "b"}, "allow": True,
            "inputs": {}, "steps": [], "label": "x", "task": "x", "prompt_id": None, "agent_id": "x",
            "entry_a": "x", "entry_b": "y", "input_index": 0, "winner": "tie", "reason": "x", "tests": []}
    return client.request(method, path, headers=headers, json=body if method in ("POST", "PUT", "PATCH") else None)


def test_no_prompt_route_lets_a_teammate_reach_someone_elses_draft(client):
    me = signup(client, _email("matrix"))
    secret = f"zanzibar{uuid.uuid4().hex[:6]}"
    pid = client.post("/api/prompts", headers=me["headers"],
                      json={"title": f"Secret {secret}", "body": f"Plan {secret} for {{{{team}}}}."}).json()["id"]
    mate = _teammate(me["org_id"])
    bad = []
    for method, path in _id_routes(("/api/prompts/{prompt_id}",)):
        r = _call(client, method, path.replace("{prompt_id}", pid), mate["headers"])
        if r.status_code < 400 or secret in r.text:
            bad.append((method, path, r.status_code, r.text[:120]))
    assert not bad, bad
    # and the author still has it, untouched
    got = client.get(f"/api/prompts/{pid}", headers=me["headers"]).json()
    assert secret in got["title"] and got["status"] == "draft"


def test_no_route_lets_another_company_reach_a_team_prompt_workflow_or_compare(client):
    me = signup(client, _email("tenant-a"))
    other = signup(client, _email("tenant-b"))
    secret = f"quixote{uuid.uuid4().hex[:6]}"
    pid = client.post("/api/prompts", headers=me["headers"],
                      json={"title": f"Team {secret}", "body": f"Team plan {secret} for {{{{team}}}}."}).json()["id"]
    assert client.post(f"/api/prompts/{pid}/publish", headers=me["headers"], json={"visibility": "org"}).status_code == 200
    wf = client.post("/api/prompt-workflows", headers=me["headers"],
                     json={"title": f"Flow {secret}", "steps": [{"prompt_id": pid}], "inputs": []})
    assert wf.status_code == 200, wf.text
    wid = wf.json()["id"]
    bt = client.post("/api/battles", headers=me["headers"],
                     json={"title": f"Compare {secret}", "task": f"Task {secret}", "inputs": [{"values": {"team": "ops"}}]})
    bid = bt.json().get("id") if bt.status_code == 200 else None
    bad = []
    for method, path in _id_routes(("/api/prompts/{prompt_id}", "/api/prompt-workflows/{wf_id}", "/api/battles/{battle_id}")):
        real = path.replace("{prompt_id}", pid).replace("{wf_id}", wid)
        if "{battle_id}" in path:
            if not bid:
                continue
            real = real.replace("{battle_id}", bid)
        if "{battle_id}" in path and method == "GET":
            continue      # comparisons are community by design (battle_router docstring); reads are open
        r = _call(client, method, real, other["headers"])
        if r.status_code < 400 or secret in r.text:
            bad.append((method, path, r.status_code, r.text[:120]))
    assert not bad, bad


def test_a_viewer_cannot_change_anything(client):
    me = signup(client, _email("viewer-owner"))
    pid = client.post("/api/prompts", headers=me["headers"],
                      json={"title": f"Shared {uuid.uuid4().hex[:6]}", "body": "Write the weekly update."}).json()["id"]
    client.post(f"/api/prompts/{pid}/publish", headers=me["headers"], json={"visibility": "org"})
    viewer = _teammate(me["org_id"], role="viewer")
    changing = [(m, p) for m, p in _id_routes(("/api/prompts/{prompt_id}", "/api/prompt-workflows/{wf_id}"))
                if m in ("PUT", "DELETE", "PATCH") or p.endswith(("/publish", "/unpublish", "/dismiss", "/tests", "/fork"))]
    bad = []
    for method, path in changing:
        r = _call(client, method, path.replace("{prompt_id}", pid).replace("{wf_id}", "wf_missing"), viewer["headers"])
        if r.status_code < 400:
            bad.append((method, path, r.status_code))
    assert not bad, bad
    for path, body in (("/api/prompts", {"title": "x", "body": "Write hi."}),
                       ("/api/prompt-workflows", {"title": "x", "steps": [], "inputs": []})):
        assert client.post(path, headers=viewer["headers"], json=body).status_code == 403, path


def test_an_extra_api_key_header_does_not_unlock_teammates_drafts(client):
    me = signup(client, _email("xkey"))
    secret = f"walrus{uuid.uuid4().hex[:6]}"
    pid = client.post("/api/prompts", headers=me["headers"],
                      json={"title": f"Draft {secret}", "body": f"Private {secret} plan."}).json()["id"]
    mate = _teammate(me["org_id"])
    h = {**mate["headers"], "X-API-Key": "made-up"}
    assert secret not in client.get("/api/prompts?scope=mine", headers=h).text
    assert client.get(f"/api/prompts/{pid}", headers=h).status_code == 404
    assert client.put(f"/api/prompts/{pid}", headers=h, json={"title": "hacked", "body": "x"}).status_code in (403, 404)
    assert client.post(f"/api/prompts/{pid}/publish", headers=h, json={"visibility": "public"}).status_code in (403, 404)


def test_an_unshared_workflow_is_its_authors_alone_and_cannot_share_a_private_step(client):
    me = signup(client, _email("wf"))
    secret = f"pelican{uuid.uuid4().hex[:6]}"
    pid = client.post("/api/prompts", headers=me["headers"],
                      json={"title": f"Step {secret}", "body": f"Do {secret} for {{{{team}}}}."}).json()["id"]
    wid = client.post("/api/prompt-workflows", headers=me["headers"],
                      json={"title": f"Flow {secret}", "steps": [{"prompt_id": pid}], "inputs": []}).json()["id"]
    mate = _teammate(me["org_id"])
    assert client.get(f"/api/prompt-workflows/{wid}", headers=mate["headers"]).status_code == 404
    assert secret not in client.get("/api/prompt-workflows?scope=all", headers=mate["headers"]).text
    assert client.delete(f"/api/prompt-workflows/{wid}", headers=mate["headers"]).status_code == 404
    # sharing the workflow is refused while its step is a private draft
    r = client.post(f"/api/prompt-workflows/{wid}/publish", headers=me["headers"], json={"visibility": "org"})
    assert r.status_code == 409 and "still private" in r.json()["detail"]
    assert client.post(f"/api/prompts/{pid}/publish", headers=me["headers"], json={"visibility": "org"}).status_code == 200
    assert client.post(f"/api/prompt-workflows/{wid}/publish", headers=me["headers"], json={"visibility": "org"}).status_code == 200
    assert client.get(f"/api/prompt-workflows/{wid}", headers=mate["headers"]).status_code == 200


def test_a_viewer_can_use_and_send_a_team_prompt_to_their_own_ai_app(client):
    me = signup(client, _email("vsend"))
    pid = client.post("/api/prompts", headers=me["headers"],
                      json={"title": f"Team {uuid.uuid4().hex[:6]}", "body": "Write the weekly update for {{team}}."}).json()["id"]
    client.post(f"/api/prompts/{pid}/publish", headers=me["headers"], json={"visibility": "org"})
    viewer = _teammate(me["org_id"], role="viewer")
    before = client.get(f"/api/prompts/{pid}", headers=me["headers"]).json()["use_count"]
    assert client.post(f"/api/prompts/{pid}/use", headers=viewer["headers"]).status_code == 200
    assert client.get(f"/api/prompts/{pid}", headers=me["headers"]).json()["use_count"] == before + 1
    assert client.post(f"/api/prompts/{pid}/send", headers=viewer["headers"], json={"values": {"team": "ops"}}).status_code == 200
    assert client.post("/api/prompts/sends/test", headers=viewer["headers"]).status_code == 200
    # still nothing that changes shared things
    assert client.put(f"/api/prompts/{pid}", headers=viewer["headers"], json={"title": "x", "body": "y"}).status_code == 403


def test_private_is_not_a_way_to_share(client):
    me = signup(client, _email("priv"))
    pid = _draft(client, me)
    assert client.post(f"/api/prompts/{pid}/publish", headers=me["headers"], json={"visibility": "private"}).status_code == 422
    assert client.get(f"/api/prompts/{pid}", headers=me["headers"]).json()["status"] == "draft"


def test_search_treats_underscore_and_percent_as_plain_characters(client):
    me = signup(client, _email("like"))
    tag = uuid.uuid4().hex[:6]
    plain = client.post("/api/prompts", headers=me["headers"], json={"title": f"Plainword {tag}", "body": "Write hello."}).json()["id"]
    under = client.post("/api/prompts", headers=me["headers"], json={"title": f"snake_case {tag}", "body": "Write hi."}).json()["id"]
    ids = {p["id"] for p in client.get("/api/prompts", headers=me["headers"], params={"scope": "mine", "q": "_"}).json()["prompts"]}
    assert under in ids and plain not in ids
    ids = {p["id"] for p in client.get("/api/prompts", headers=me["headers"], params={"scope": "mine", "q": "%"}).json()["prompts"]}
    assert plain not in ids


def test_another_company_never_sees_unpublished_ai_check_or_marks(client):
    me = signup(client, _email("aic"))
    other = signup(client, _email("aic-other"))
    pid = client.post("/api/prompts", headers=me["headers"],
                      json={"title": f"Pub {uuid.uuid4().hex[:6]}", "body": "Write a friendly hello."}).json()["id"]
    client.post(f"/api/prompts/{pid}/publish", headers=me["headers"], json={"visibility": "public"})
    got = client.get(f"/api/prompts/{pid}", headers=other["headers"]).json()
    assert got["owned"] is False and got.get("ai_check") is None and got.get("dismissed") == []


def test_a_shared_workflow_can_be_unshared(client):
    me = signup(client, _email("wfun"))
    pid = client.post("/api/prompts", headers=me["headers"],
                      json={"title": f"S {uuid.uuid4().hex[:6]}", "body": "Write for {{team}}."}).json()["id"]
    client.post(f"/api/prompts/{pid}/publish", headers=me["headers"], json={"visibility": "org"})
    wid = client.post("/api/prompt-workflows", headers=me["headers"],
                      json={"title": "F", "steps": [{"prompt_id": pid}], "inputs": []}).json()["id"]
    client.post(f"/api/prompt-workflows/{wid}/publish", headers=me["headers"], json={"visibility": "org"})
    mate = _teammate(me["org_id"])
    assert client.get(f"/api/prompt-workflows/{wid}", headers=mate["headers"]).status_code == 200
    r = client.post(f"/api/prompt-workflows/{wid}/unpublish", headers=me["headers"])
    assert r.status_code == 200 and r.json()["status"] == "draft"
    assert client.get(f"/api/prompt-workflows/{wid}", headers=mate["headers"]).status_code == 404
