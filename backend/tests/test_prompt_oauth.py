"""Sign in with Arceo (prompts/oauth.py): how Claude, ChatGPT and other AI apps connect to /mcp.

The whole MCP authorization flow over real HTTP through TestClient: discovery,
dynamic registration, /authorize, the person's Allow in the app, /token with
PKCE, then /mcp with the access token. Plus everything that must stop working."""

from __future__ import annotations

import base64
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from mcp.types import LATEST_PROTOCOL_VERSION

from db import get_db
from prompts import oauth
from tests.prompt_helpers import signup

REDIRECT = "https://claude.ai/api/mcp/auth_callback"
INIT = {"jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {"protocolVersion": LATEST_PROTOCOL_VERSION, "capabilities": {},
                   "clientInfo": {"name": "pytest", "version": "0"}}}


def _person(client, tag="oauth", role=None) -> dict:
    p = signup(client, f"{tag}-{uuid.uuid4().hex[:8]}@example.com")
    with get_db() as conn:
        p["user_id"] = conn.execute("SELECT id FROM users WHERE email = %s", (p["email"],)).fetchone()["id"]
    return p


def _register(client, name="Claude", redirect=REDIRECT, **extra) -> dict:
    r = client.post("/register", json={"redirect_uris": [redirect], "client_name": name,
                                       "token_endpoint_auth_method": "none", **extra})
    assert r.status_code == 201, r.text
    return r.json()


def _pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def _start(client, app, redirect=REDIRECT, state="st8", **extra) -> tuple[str, str]:
    """/authorize -> (consent request id, PKCE verifier)."""
    verifier, challenge = _pkce()
    q = {"response_type": "code", "client_id": app["client_id"], "redirect_uri": redirect,
         "code_challenge": challenge, "code_challenge_method": "S256", "state": state, **extra}
    r = client.get("/authorize", params=q, follow_redirects=False)
    assert r.status_code == 302, r.text
    loc = urlparse(r.headers["location"])
    assert loc.path == "/connect/allow"
    return parse_qs(loc.query)["request"][0], verifier


def _allow(client, who, request_id, allow=True) -> dict:
    r = client.post(f"/api/oauth/requests/{request_id}/decision", headers=who["headers"], json={"allow": allow})
    assert r.status_code == 200, r.text
    return parse_qs(urlparse(r.json()["redirect"]).query)


def _token(client, app, **form) -> "object":
    return client.post("/token", data={"client_id": app["client_id"], **form})


def _connect(client, who, name="Claude") -> tuple[dict, dict]:
    """The full flow: returns (app registration, token response)."""
    app = _register(client, name)
    rid, verifier = _start(client, app)
    back = _allow(client, who, rid)
    r = _token(client, app, grant_type="authorization_code", code=back["code"][0], redirect_uri=REDIRECT,
               code_verifier=verifier)
    assert r.status_code == 200, r.text
    return app, r.json()


def _mcp(client, token, payload=INIT):
    return client.post("/mcp", json=payload, headers={"Authorization": f"Bearer {token}",
                                                       "Accept": "application/json, text/event-stream"})


def _tool(client, token, name, args=None) -> str:
    r = _mcp(client, token, {"jsonrpc": "2.0", "id": 2, "method": "tools/call",
                             "params": {"name": name, "arguments": args or {}}})
    assert r.status_code == 200, r.text
    return "".join(c["text"] for c in r.json()["result"]["content"])


# ── discovery ────────────────────────────────────────────────────────────

def test_a_401_from_mcp_points_to_the_sign_in(client):
    r = client.post("/mcp", json=INIT)
    assert r.status_code == 401
    assert f'resource_metadata="{oauth.ISSUER}/.well-known/oauth-protected-resource/mcp"' in r.headers["www-authenticate"]
    for path in ("/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"):
        meta = client.get(path).json()
        assert meta["resource"].rstrip("/") == oauth.RESOURCE
        assert [s.rstrip("/") for s in meta["authorization_servers"]] == [oauth.ISSUER]
    server = client.get("/.well-known/oauth-authorization-server").json()
    assert server["registration_endpoint"] == oauth.ISSUER + "/register"
    assert server["code_challenge_methods_supported"] == ["S256"]
    assert server["scopes_supported"] == ["prompts"]


# ── the happy path ───────────────────────────────────────────────────────

def test_register_allow_token_then_use_the_tools(client):
    me = _person(client)
    app = _register(client, "Claude")
    rid, verifier = _start(client, app, resource=oauth.RESOURCE)
    shown = client.get(f"/api/oauth/requests/{rid}", headers=me["headers"]).json()
    assert shown == {"app": "Claude", "returns_to": "claude.ai"}
    back = _allow(client, me, rid)
    assert back["state"] == ["st8"]
    r = _token(client, app, grant_type="authorization_code", code=back["code"][0], redirect_uri=REDIRECT,
               code_verifier=verifier)
    assert r.status_code == 200, r.text
    tok = r.json()
    assert tok["access_token"].startswith("ao_") and tok["refresh_token"].startswith("ar_")
    assert tok["token_type"].lower() == "bearer" and tok["expires_in"] == 3600 and tok["scope"] == "prompts"

    assert _mcp(client, tok["access_token"]).status_code == 200
    r = client.post("/api/prompts", headers=me["headers"],
                    json={"title": f"Heron report {uuid.uuid4().hex[:6]}", "body": "Write the heron report."})
    pid = r.json()["id"]
    assert "Write the heron report." in _tool(client, tok["access_token"], "use_prompt", {"id": pid})
    with get_db() as conn:
        row = conn.execute("SELECT detail FROM audit_log WHERE action = 'AI_APP_USED_PROMPT' AND resource = %s",
                           (pid,)).fetchone()
    assert row["detail"].startswith("Claude used 'Heron report")
    # nothing secret is stored as given
    with get_db() as conn:
        hashes = [r["token_hash"] for r in conn.execute(
            "SELECT token_hash FROM prompt_oauth_grants g JOIN prompt_oauth_connections c "
            "ON c.id = g.connection_id WHERE c.user_id = %s", (me["user_id"],)).fetchall()]
    assert tok["access_token"] not in hashes and oauth.hash_token(tok["access_token"]) in hashes


def test_a_second_allow_reuses_the_connection(client):
    me = _person(client)
    app = _register(client, "ChatGPT", "https://chatgpt.com/connector_platform_oauth_redirect")
    for _ in range(2):
        rid, _v = _start(client, app, redirect="https://chatgpt.com/connector_platform_oauth_redirect")
        _allow(client, me, rid)
    apps = [c for c in client.get("/api/prompts/connections", headers=me["headers"]).json()["connections"]
            if c["kind"] == "app"]
    assert len(apps) == 1 and apps[0]["name"] == "ChatGPT" and apps[0]["mine"]


def test_cancel_sends_the_app_access_denied(client):
    me = _person(client)
    app = _register(client)
    rid, _v = _start(client, app)
    back = _allow(client, me, rid, allow=False)
    assert back["error"] == ["access_denied"] and back["state"] == ["st8"] and "code" not in back
    # answered once only
    r = client.post(f"/api/oauth/requests/{rid}/decision", headers=me["headers"], json={"allow": True})
    assert r.status_code == 404


def test_a_viewer_can_connect(client):
    me = _person(client)
    with get_db() as conn:
        conn.execute("UPDATE users SET role = 'viewer' WHERE id = %s", (me["user_id"],))
    from auth import create_token
    me["headers"] = {"Authorization": f"Bearer {create_token(me['user_id'], me['email'], 'viewer', me['org_id'])}"}
    _app, tok = _connect(client, me)
    assert _mcp(client, tok["access_token"]).status_code == 200


# ── what must not work ──────────────────────────────────────────────────

@pytest.mark.parametrize("uri", ["javascript:alert(1)", "data:text/html,hi", "file:///etc/passwd",
                                 "http://evil.example.com/cb", "https://ok.example.com/cb#frag"])
def test_unsafe_redirects_are_refused_at_registration(client, uri):
    r = client.post("/register", json={"redirect_uris": [uri], "client_name": "x",
                                       "token_endpoint_auth_method": "none"})
    assert r.status_code == 400


@pytest.mark.parametrize("uri", ["http://localhost:6274/oauth/callback", "http://127.0.0.1:33418/",
                                 "cursor://anysphere.cursor-retrieval/oauth/callback", "https://vscode.dev/redirect"])
def test_desktop_and_local_redirects_are_allowed(client, uri):
    assert client.post("/register", json={"redirect_uris": [uri], "client_name": "x",
                                          "token_endpoint_auth_method": "none"}).status_code == 201


def test_wrong_verifier_or_redirect_gets_no_tokens(client):
    me = _person(client)
    app = _register(client)
    rid, verifier = _start(client, app)
    code = _allow(client, me, rid)["code"][0]
    assert _token(client, app, grant_type="authorization_code", code=code, redirect_uri=REDIRECT,
                  code_verifier="x" * 50).status_code == 400
    assert _token(client, app, grant_type="authorization_code", code=code, redirect_uri="https://claude.ai/other",
                  code_verifier=verifier).status_code == 400


def test_a_code_used_twice_turns_the_connection_off(client):
    me = _person(client)
    app = _register(client)
    rid, verifier = _start(client, app)
    code = _allow(client, me, rid)["code"][0]
    first = _token(client, app, grant_type="authorization_code", code=code, redirect_uri=REDIRECT,
                   code_verifier=verifier)
    assert first.status_code == 200
    again = _token(client, app, grant_type="authorization_code", code=code, redirect_uri=REDIRECT,
                   code_verifier=verifier)
    assert again.status_code == 400
    r = _mcp(client, first.json()["access_token"])
    assert r.status_code == 401 and "turned off" in r.json()["detail"]


def test_refresh_replaces_both_tokens_and_a_reused_one_ends_it(client):
    me = _person(client)
    app, tok = _connect(client, me)
    r = _token(client, app, grant_type="refresh_token", refresh_token=tok["refresh_token"])
    assert r.status_code == 200, r.text
    new = r.json()
    assert new["refresh_token"] != tok["refresh_token"] and new["access_token"] != tok["access_token"]
    assert _mcp(client, new["access_token"]).status_code == 200
    # the old refresh token comes back: someone copied it
    assert _token(client, app, grant_type="refresh_token", refresh_token=tok["refresh_token"]).status_code == 400
    assert _mcp(client, new["access_token"]).status_code == 401


def test_another_apps_code_or_refresh_token_is_refused(client):
    me = _person(client)
    app, tok = _connect(client, me)
    other = _register(client, "Other")
    assert _token(client, other, grant_type="refresh_token", refresh_token=tok["refresh_token"]).status_code == 400


def test_expired_access_token_says_so(client):
    me = _person(client)
    _app, tok = _connect(client, me)
    with get_db() as conn:
        conn.execute("UPDATE prompt_oauth_grants SET expires_at = %s WHERE token_hash = %s",
                     ((datetime.utcnow() - timedelta(seconds=1)).isoformat(), oauth.hash_token(tok["access_token"])))
    r = _mcp(client, tok["access_token"])
    assert r.status_code == 401 and "expired" in r.json()["detail"]


def test_a_deactivated_person_or_one_who_left_the_org_is_cut_off(client):
    me = _person(client)
    _app, tok = _connect(client, me)
    elsewhere = _person(client, "elsewhere")
    with get_db() as conn:
        conn.execute("UPDATE users SET org_id = %s WHERE id = %s", (elsewhere["org_id"], me["user_id"]))
    assert _mcp(client, tok["access_token"]).status_code == 401
    you = _person(client)
    _app, tok = _connect(client, you)
    with get_db() as conn:
        conn.execute("UPDATE users SET disabled_at = %s WHERE id = %s", (datetime.utcnow().isoformat(), you["user_id"]))
    assert _mcp(client, tok["access_token"]).status_code == 401


def test_expired_or_unknown_consent_requests_are_gone(client):
    me = _person(client)
    app = _register(client)
    rid, _v = _start(client, app)
    with get_db() as conn:
        conn.execute("UPDATE prompt_oauth_requests SET expires_at = %s WHERE id = %s",
                     ((datetime.utcnow() - timedelta(seconds=1)).isoformat(), rid))
    assert client.get(f"/api/oauth/requests/{rid}", headers=me["headers"]).status_code == 404
    assert client.get("/api/oauth/requests/nope", headers=me["headers"]).status_code == 404
    assert client.get(f"/api/oauth/requests/{rid}").status_code == 401        # signed in only


def test_a_foreign_resource_or_scope_is_refused(client):
    app = _register(client)
    verifier, challenge = _pkce()
    base = {"response_type": "code", "client_id": app["client_id"], "redirect_uri": REDIRECT,
            "code_challenge": challenge, "code_challenge_method": "S256", "state": "s"}
    for extra in ({"resource": "https://evil.example.com/mcp"}, {"scope": "admin"}):
        r = client.get("/authorize", params={**base, **extra}, follow_redirects=False)
        assert r.status_code in (302, 400)
        if r.status_code == 302:
            assert "error=" in r.headers["location"] and "/connect/allow" not in r.headers["location"]


# ── the Connected apps list ─────────────────────────────────────────────

def test_disconnect_turns_it_off_and_admins_see_everyone(client):
    admin = _person(client, "admin")
    _app, tok = _connect(client, admin, "Claude")
    # a teammate (editor) in the same org with their own app
    from auth import create_token, hash_password
    mate_id, mate_email = uuid.uuid4().hex[:12], f"mate-{uuid.uuid4().hex[:6]}@example.com"
    with get_db() as conn:
        conn.execute("INSERT INTO users (id, email, password_hash, name, role, org_id, created_at) "
                     "VALUES (%s, %s, %s, 'Mate', 'editor', %s, %s)",
                     (mate_id, mate_email, hash_password("pw12345678"), admin["org_id"], datetime.utcnow().isoformat()))
    mate = {"headers": {"Authorization": f"Bearer {create_token(mate_id, mate_email, 'editor', admin['org_id'])}"}}
    _app2, mate_tok = _connect(client, mate, "ChatGPT")

    mine = client.get("/api/prompts/connections", headers=mate["headers"]).json()["connections"]
    assert [c["name"] for c in mine] == ["ChatGPT"] and "person" not in mine[0]
    assert client.get("/api/prompts/connections?all=1", headers=mate["headers"]).status_code == 403
    everyone = client.get("/api/prompts/connections?all=1", headers=admin["headers"]).json()["connections"]
    assert {(c["name"], c["person"]) for c in everyone} >= {("Claude", admin["email"].split("@")[0]), ("ChatGPT", "Mate")}

    # the teammate can't turn off the admin's; the admin can turn off the teammate's
    admin_conn = next(c for c in everyone if c["name"] == "Claude")
    mate_conn = next(c for c in everyone if c["name"] == "ChatGPT")
    assert client.delete(f"/api/prompts/connections/{admin_conn['id']}", headers=mate["headers"]).status_code == 404
    assert _mcp(client, tok["access_token"]).status_code == 200
    assert client.delete(f"/api/prompts/connections/{mate_conn['id']}", headers=admin["headers"]).status_code == 200
    r = _mcp(client, mate_tok["access_token"])
    assert r.status_code == 401 and "turned off" in r.json()["detail"]


def test_pasted_keys_show_in_the_list_and_disconnect_too(client):
    me = _person(client)
    key = client.post("/api/prompts/agent-tokens", headers=me["headers"], json={"label": "Cursor"}).json()
    rows = client.get("/api/prompts/connections", headers=me["headers"]).json()["connections"]
    assert [(c["kind"], c["name"]) for c in rows] == [("key", "Cursor")]
    assert client.delete(f"/api/prompts/connections/{key['id']}", headers=me["headers"]).status_code == 200
    r = client.post("/mcp", json=INIT, headers={"Authorization": f"Bearer {key['token']}",
                                                "Accept": "application/json, text/event-stream"})
    assert r.status_code == 401
