"""Sign in with Arceo: how AI apps (Claude, ChatGPT, Copilot, Cursor...) connect to /mcp.

The MCP authorization spec (OAuth 2.1), built from the official SDK's pieces
(mcp.server.auth, mcp 1.30): this module is the storage behind them.

  1. The app finds us: a 401 from /mcp points at
     /.well-known/oauth-protected-resource/mcp, which names this server as the
     authorization server (/.well-known/oauth-authorization-server).
  2. It registers itself (/register, dynamic client registration) and sends the
     person to /authorize with a PKCE challenge. We keep that request
     (prompt_oauth_requests, 10 min) and send the browser to the app's own
     consent page, <APP_URL>/connect/allow?request=<id>.
  3. Signed in to Arceo, the person sees the app's name and the website it will
     return to, and presses Allow (POST /api/oauth/requests/{id}/decision, a
     normal logged-in call). That makes (or reuses) a connection and a one-time
     code, and the browser goes back to the app.
  4. The app swaps the code for tokens at /token (the SDK checks PKCE and the
     redirect): an `ao_` access token (1 hour) and an `ar_` refresh token
     (30 days, replaced on every use).
  5. /mcp takes the `ao_` token (resolve()) the way it takes an `ap_` key.

Only the sha256 of a code or token is stored. A code or refresh token used a
second time revokes the whole connection (it was copied). A connection stops
working when it is disconnected, when its person is deactivated or leaves the
org. User-facing wording: "app", "connection", "Allow", never "token".
"""

from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
from datetime import datetime, timedelta
from typing import Optional
from urllib.parse import urlparse

import anyio
from mcp.server.auth.provider import (AccessToken, AuthorizationCode, AuthorizationParams, AuthorizeError,
                                      RefreshToken, RegistrationError, TokenError, construct_redirect_uri)
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken

import db
import encryption
from db import get_db, log_audit

from . import store
from .agent_tokens import AgentCaller

# Where this server is reachable (the OAuth issuer; /mcp hangs off it) and where
# the app's pages are. Both are app.arceoai.app in production; locally the API
# and the Vite app run on different ports.
ISSUER = os.getenv("ARCEO_OAUTH_ISSUER", "https://app.arceoai.app").rstrip("/")
APP_URL = (os.getenv("ARCEO_APP_URL") or ISSUER).rstrip("/")
RESOURCE = ISSUER + "/mcp"
SCOPE = "prompts"

REQUEST_TTL = timedelta(minutes=10)
CODE_TTL = timedelta(minutes=5)
ACCESS_TTL = timedelta(hours=1)
REFRESH_TTL = timedelta(days=30)
TOUCH_EVERY = timedelta(seconds=60)

ACCESS_PREFIX, REFRESH_PREFIX = "ao_", "ar_"
_WELL_FORMED = re.compile(r"^a[or]_[A-Za-z0-9_-]{32,64}$")
MAX_REDIRECTS = 10
MAX_URI_CHARS = 2_000
NAME_MAX = 80
_BLOCKED_SCHEMES = {"javascript", "data", "file", "vbscript", "about", "blob", "filesystem", "ftp", "ws", "wss"}


def now() -> datetime:
    return datetime.utcnow()


def _iso(t: datetime) -> str:
    return t.isoformat()


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def clean_name(name: Optional[str]) -> str:
    text = " ".join((name or "").split())[:NAME_MAX].strip()
    return text or "An AI app"


def redirect_ok(uri: str) -> bool:
    """https anywhere; http only back to this computer (an app's local listener);
    an app's own scheme (cursor://, vscode://, com.example.app:/) for desktop apps.
    Never a scheme a browser would run or read from."""
    if not uri or len(uri) > MAX_URI_CHARS:
        return False
    p = urlparse(uri)
    scheme = (p.scheme or "").lower()
    if not scheme or scheme in _BLOCKED_SCHEMES or p.fragment:
        return False
    if scheme == "https":
        return bool(p.hostname)
    if scheme == "http":
        host = (p.hostname or "").lower()
        if host == "localhost":
            return True
        try:
            return ipaddress.ip_address(host).is_loopback
        except ValueError:
            return False
    return bool(re.fullmatch(r"[a-z][a-z0-9+.-]*", scheme))


def redirect_site(uri: str) -> str:
    """What the consent page shows as "it will return to": the host, or the app scheme."""
    p = urlparse(uri)
    if p.scheme in ("http", "https"):
        return p.hostname or uri
    return f"{p.scheme}://"


def _in_system(fn, *args):
    """Pre-auth lookups have to find rows whichever org made them, like login does."""
    ctx = db.current_org.set("system")
    try:
        return fn(*args)
    finally:
        db.current_org.reset(ctx)


# ── clients ──────────────────────────────────────────────────────────────

def _load_client(client_id: str) -> Optional[OAuthClientInformationFull]:
    with get_db() as conn:
        row = conn.execute("SELECT * FROM prompt_oauth_clients WHERE id = %s", (client_id,)).fetchone()
    if row is None:
        return None
    info = json.loads(row["info"])
    info["client_id"] = row["id"]
    info["client_secret"] = encryption.read(row, "client_secret")
    return OAuthClientInformationFull.model_validate(info)


def _save_client(client: OAuthClientInformationFull) -> None:
    uris = [str(u) for u in (client.redirect_uris or [])]
    if not uris or len(uris) > MAX_REDIRECTS or not all(redirect_ok(u) for u in uris):
        raise RegistrationError("invalid_redirect_uri",
                                "Each redirect address must be https, a local address on this computer, "
                                "or the app's own address.")
    client.client_name = clean_name(client.client_name)
    info = client.model_dump(mode="json", exclude={"client_id", "client_secret"}, exclude_none=True)
    plain, enc = encryption.split(client.client_secret)
    with get_db() as conn:
        conn.execute(
            "INSERT INTO prompt_oauth_clients (id, client_name, info, client_secret, client_secret_enc, created_at) "
            "VALUES (%s, %s, %s, %s, %s, %s)",
            (client.client_id, client.client_name, json.dumps(info), plain, enc, _iso(now())))


# ── the consent step (called from the app, signed in) ───────────────────

def _save_request(client: OAuthClientInformationFull, params: AuthorizationParams) -> str:
    rid = secrets.token_urlsafe(24)
    data = {"state": params.state, "scopes": params.scopes or [SCOPE], "code_challenge": params.code_challenge,
            "redirect_uri": str(params.redirect_uri),
            "redirect_uri_provided_explicitly": params.redirect_uri_provided_explicitly,
            "resource": params.resource}
    t = now()
    with get_db() as conn:
        conn.execute(
            "INSERT INTO prompt_oauth_requests (id, client_id, params, created_at, expires_at) "
            "VALUES (%s, %s, %s, %s, %s)",
            (rid, client.client_id, json.dumps(data), _iso(t), _iso(t + REQUEST_TTL)))
    return rid


def _open_request(conn, request_id: str) -> Optional[dict]:
    row = conn.execute(
        "SELECT r.*, c.client_name FROM prompt_oauth_requests r "
        "JOIN prompt_oauth_clients c ON c.id = r.client_id WHERE r.id = %s", (request_id,)).fetchone()
    if row is None or row["used_at"] or row["expires_at"] < _iso(now()):
        return None
    out = dict(row)
    out["params"] = json.loads(row["params"])
    return out


def describe_request(request_id: str) -> Optional[dict]:
    """What the consent page shows: the app's name and where it will send the person back."""
    def work():
        with get_db() as conn:
            return _open_request(conn, request_id)
    req = _in_system(work)
    if req is None:
        return None
    return {"app": clean_name(req["client_name"]), "returns_to": redirect_site(req["params"]["redirect_uri"])}


def decide(request_id: str, user: dict, allow: bool) -> Optional[str]:
    """The person's answer. Returns where to send the browser (back to the app), or None
    if the request is gone (expired, already answered, or never existed)."""
    def work():
        with get_db() as conn:
            req = _open_request(conn, request_id)
            if req is None:
                return None
            spent = conn.execute(
                "UPDATE prompt_oauth_requests SET used_at = %s WHERE id = %s AND used_at IS NULL RETURNING id",
                (_iso(now()), request_id)).fetchone()
            if spent is None:
                return None
            p = req["params"]
            if not allow:
                return construct_redirect_uri(p["redirect_uri"], error="access_denied",
                                              error_description="The person chose not to connect.",
                                              state=p.get("state"))
            org_id, user_id = user["org_id"], user["sub"]
            conn_row = conn.execute(
                "SELECT id FROM prompt_oauth_connections WHERE user_id = %s AND org_id = %s AND client_id = %s "
                "AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1",
                (user_id, org_id, req["client_id"])).fetchone()
            if conn_row is None:
                connection_id = store.new_id("poc")
                conn.execute(
                    "INSERT INTO prompt_oauth_connections (id, org_id, user_id, client_id, client_name, created_at) "
                    "VALUES (%s, %s, %s, %s, %s, %s)",
                    (connection_id, org_id, user_id, req["client_id"], clean_name(req["client_name"]),
                     _iso(now())))
                log_audit(conn, user_id, user.get("email"), "CONNECT_AI_APP", resource=connection_id,
                          detail=f"Connected {clean_name(req['client_name'])} to Arceo Prompts", org_id=org_id)
            else:
                connection_id = conn_row["id"]
            code = secrets.token_urlsafe(32)
            _insert_grant(conn, org_id, connection_id, "code", code, CODE_TTL,
                          {k: p.get(k) for k in ("code_challenge", "redirect_uri",
                                                 "redirect_uri_provided_explicitly", "resource", "scopes")})
            return construct_redirect_uri(p["redirect_uri"], code=code, state=p.get("state"))
    return _in_system(work)


# ── grants ───────────────────────────────────────────────────────────────

def _insert_grant(conn, org_id: str, connection_id: str, kind: str, token: str, ttl: timedelta,
                  params: Optional[dict] = None) -> datetime:
    t = now()
    expires = t + ttl
    conn.execute(
        "INSERT INTO prompt_oauth_grants (id, org_id, connection_id, kind, token_hash, params, created_at, expires_at) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
        (store.new_id("pog"), org_id, connection_id, kind, hash_token(token),
         json.dumps(params) if params is not None else None, _iso(t), _iso(expires)))
    return expires


def _grant(conn, token: str, kind: str) -> Optional[dict]:
    """The grant row for a presented code/token with its connection and person, or None."""
    digest = hash_token(token)
    row = conn.execute(
        "SELECT g.*, c.user_id, c.client_id, c.client_name, c.revoked_at, c.last_used_at, "
        "c.org_id AS connection_org, u.org_id AS user_org_id, u.disabled_at "
        "FROM prompt_oauth_grants g JOIN prompt_oauth_connections c ON c.id = g.connection_id "
        "JOIN users u ON u.id = c.user_id WHERE g.token_hash = %s AND g.kind = %s", (digest, kind)).fetchone()
    if row is None or not hmac.compare_digest(row["token_hash"], digest):
        return None
    return dict(row)


def _alive(row: dict) -> bool:
    return (not row["revoked_at"] and not row["disabled_at"] and row["user_org_id"] == row["connection_org"]
            and row["expires_at"] >= _iso(now()))


def _revoke_connection(conn, connection_id: str) -> None:
    conn.execute("UPDATE prompt_oauth_connections SET revoked_at = COALESCE(revoked_at, %s) WHERE id = %s",
                 (_iso(now()), connection_id))


def _spend(conn, row: dict) -> bool:
    """Mark a code / refresh token used, once. A second use means it was copied: the
    whole connection is turned off."""
    done = conn.execute("UPDATE prompt_oauth_grants SET used_at = %s WHERE id = %s AND used_at IS NULL RETURNING id",
                        (_iso(now()), row["id"])).fetchone()
    if done is None:
        _revoke_connection(conn, row["connection_id"])
        return False
    return True


def _issue(conn, org_id: str, connection_id: str, scopes: list[str]) -> OAuthToken:
    access = ACCESS_PREFIX + secrets.token_urlsafe(32)
    refresh = REFRESH_PREFIX + secrets.token_urlsafe(32)
    _insert_grant(conn, org_id, connection_id, "access", access, ACCESS_TTL)
    _insert_grant(conn, org_id, connection_id, "refresh", refresh, REFRESH_TTL, {"scopes": scopes})
    return OAuthToken(access_token=access, token_type="Bearer", expires_in=int(ACCESS_TTL.total_seconds()),
                      refresh_token=refresh, scope=" ".join(scopes))


def _epoch(iso: str) -> int:
    return int(datetime.fromisoformat(iso).timestamp())


class _Code(AuthorizationCode):
    grant_id: str
    connection_id: str
    org_id: str


class _Refresh(RefreshToken):
    grant_id: str
    connection_id: str
    org_id: str


class ArceoOAuthProvider:
    """mcp.server.auth's OAuthAuthorizationServerProvider, on Postgres. The SDK handlers
    validate requests (PKCE, redirect match, expiry, client secret); this stores and issues."""

    async def get_client(self, client_id: str) -> Optional[OAuthClientInformationFull]:
        return await anyio.to_thread.run_sync(_in_system, _load_client, client_id)

    async def register_client(self, client_info: OAuthClientInformationFull) -> None:
        await anyio.to_thread.run_sync(_in_system, _save_client, client_info)

    async def authorize(self, client: OAuthClientInformationFull, params: AuthorizationParams) -> str:
        if params.resource and params.resource.rstrip("/") != RESOURCE:
            raise AuthorizeError("invalid_request", "This server only signs in to Arceo Prompts.")
        if params.scopes and any(s != SCOPE for s in params.scopes):
            raise AuthorizeError("invalid_scope", f"The only scope is '{SCOPE}'.")
        rid = await anyio.to_thread.run_sync(_in_system, _save_request, client, params)
        return f"{APP_URL}/connect/allow?request={rid}"

    async def load_authorization_code(self, client: OAuthClientInformationFull,
                                      authorization_code: str) -> Optional[_Code]:
        def work():
            with get_db() as conn:
                row = _grant(conn, authorization_code, "code")
                if row is not None and row["used_at"]:   # a code used twice: it was copied
                    _revoke_connection(conn, row["connection_id"])
                    return None
            if row is None or row["client_id"] != client.client_id or not _alive(row):
                return None
            p = json.loads(row["params"] or "{}")
            return _Code(code=authorization_code, scopes=p.get("scopes") or [SCOPE],
                         expires_at=float(_epoch(row["expires_at"])), client_id=row["client_id"],
                         code_challenge=p["code_challenge"], redirect_uri=p["redirect_uri"],
                         redirect_uri_provided_explicitly=bool(p.get("redirect_uri_provided_explicitly")),
                         resource=p.get("resource"), subject=row["user_id"], grant_id=row["id"],
                         connection_id=row["connection_id"], org_id=row["org_id"])
        return await anyio.to_thread.run_sync(_in_system, work)

    async def exchange_authorization_code(self, client: OAuthClientInformationFull,
                                          authorization_code: _Code) -> OAuthToken:
        def work():
            with get_db() as conn:
                row = _grant(conn, authorization_code.code, "code")
                if row is None or not _spend(conn, row):
                    return None
                return _issue(conn, authorization_code.org_id, authorization_code.connection_id,
                              authorization_code.scopes)
        token = await anyio.to_thread.run_sync(_in_system, work)
        if token is None:
            raise TokenError("invalid_grant", "That sign-in code was already used. Connect again.")
        return token

    async def load_refresh_token(self, client: OAuthClientInformationFull,
                                 refresh_token: str) -> Optional[_Refresh]:
        def work():
            with get_db() as conn:
                row = _grant(conn, refresh_token, "refresh")
                if row is None or row["client_id"] != client.client_id or not _alive(row):
                    return None
                if row["used_at"]:   # an old one came back: it was copied
                    _revoke_connection(conn, row["connection_id"])
                    return None
            p = json.loads(row["params"] or "{}")
            return _Refresh(token=refresh_token, client_id=row["client_id"], scopes=p.get("scopes") or [SCOPE],
                            expires_at=_epoch(row["expires_at"]), subject=row["user_id"], grant_id=row["id"],
                            connection_id=row["connection_id"], org_id=row["org_id"])
        return await anyio.to_thread.run_sync(_in_system, work)

    async def exchange_refresh_token(self, client: OAuthClientInformationFull, refresh_token: _Refresh,
                                     scopes: list[str]) -> OAuthToken:
        def work():
            with get_db() as conn:
                row = _grant(conn, refresh_token.token, "refresh")
                if row is None or not _spend(conn, row):
                    return None
                return _issue(conn, refresh_token.org_id, refresh_token.connection_id, scopes or refresh_token.scopes)
        token = await anyio.to_thread.run_sync(_in_system, work)
        if token is None:
            raise TokenError("invalid_grant", "That sign-in has ended. Connect again.")
        return token

    async def load_access_token(self, token: str) -> Optional[AccessToken]:
        caller, _ = await anyio.to_thread.run_sync(resolve, token)
        if caller is None:
            return None
        return AccessToken(token=token, client_id=caller.token_id, scopes=[SCOPE], subject=caller.user_id)

    async def revoke_token(self, token: AccessToken | RefreshToken) -> None:
        def work():
            with get_db() as conn:
                for kind in ("access", "refresh"):
                    row = _grant(conn, token.token, kind)
                    if row is not None:
                        _revoke_connection(conn, row["connection_id"])
                        return
        await anyio.to_thread.run_sync(_in_system, work)


# ── /mcp ─────────────────────────────────────────────────────────────────

def is_ours(token: Optional[str]) -> bool:
    return bool(token) and token.startswith(ACCESS_PREFIX)


def resolve(token: Optional[str]) -> tuple[Optional[AgentCaller], str]:
    """(caller, "") for a working `ao_` access token, else (None, "invalid" | "revoked" | "expired")."""
    if not token or not _WELL_FORMED.match(token) or not token.startswith(ACCESS_PREFIX):
        return None, "invalid"

    def work():
        with get_db() as conn:
            row = _grant(conn, token, "access")
            if row is None:
                return None, "invalid"
            if row["revoked_at"]:
                return None, "revoked"
            if row["disabled_at"] or row["user_org_id"] != row["connection_org"]:
                return None, "invalid"
            if row["expires_at"] < _iso(now()):
                return None, "expired"
            last = row["last_used_at"]
            if not last or now() - datetime.fromisoformat(last) >= TOUCH_EVERY:
                conn.execute("UPDATE prompt_oauth_connections SET last_used_at = %s WHERE id = %s",
                             (_iso(now()), row["connection_id"]))
            return AgentCaller(token_id=row["connection_id"], user_id=row["user_id"], org_id=row["connection_org"],
                               client_name=clean_name(row["client_name"]), via="oauth"), ""
    return _in_system(work)


# ── connections, for the Connected apps list ────────────────────────────

_CONN_COLS = "c.id, c.client_name, c.created_at, c.last_used_at, c.revoked_at, c.user_id, u.email, u.name"


def list_connections(org_id: str, user_id: Optional[str]) -> list[dict]:
    """App connections in the org (one person's when user_id is given), working ones first."""
    where, args = "c.org_id = %s", [org_id]
    if user_id:
        where += " AND c.user_id = %s"
        args.append(user_id)
    with get_db() as conn:
        rows = conn.execute(
            f"SELECT {_CONN_COLS} FROM prompt_oauth_connections c JOIN users u ON u.id = c.user_id WHERE {where} "
            "ORDER BY (c.revoked_at IS NOT NULL), c.created_at DESC LIMIT 200", tuple(args)).fetchall()
    return [dict(r) for r in rows]


def disconnect(connection_id: str, org_id: str, user_id: Optional[str], by: dict) -> bool:
    """Turn a connection off (its owner, or an admin when user_id is None). Idempotent."""
    where, args = "id = %s AND org_id = %s", [connection_id, org_id]
    if user_id:
        where += " AND user_id = %s"
        args.append(user_id)
    with get_db() as conn:
        row = conn.execute(
            f"UPDATE prompt_oauth_connections SET revoked_at = COALESCE(revoked_at, %s) WHERE {where} "
            "RETURNING id, client_name, user_id", (_iso(now()), *args)).fetchone()
        if row is None:
            return False
        log_audit(conn, by.get("sub"), by.get("email"), "DISCONNECT_AI_APP", resource=connection_id,
                  detail=f"Disconnected {clean_name(row['client_name'])} from Arceo Prompts", org_id=org_id)
    return True


def purge_expired(conn) -> int:
    """Housekeeping: spent or expired requests and grants older than a day."""
    cutoff = _iso(now() - timedelta(days=1))
    n = conn.execute("DELETE FROM prompt_oauth_requests WHERE expires_at < %s", (cutoff,)).rowcount or 0
    n += conn.execute("DELETE FROM prompt_oauth_grants WHERE expires_at < %s", (cutoff,)).rowcount or 0
    return n

