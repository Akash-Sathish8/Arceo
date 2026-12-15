"""HTTP surface for "Sign in with Arceo" (prompts/oauth.py) and the Connected apps list.

  GET     /api/oauth/requests/{id}            what the Allow page shows: {app, returns_to}
  POST    /api/oauth/requests/{id}/decision   {allow} -> {redirect}: back to the app
  GET     /api/prompts/connections            your apps and keys; ?all=1 (admin): everyone's
  DELETE  /api/prompts/connections/{id}       turn one off: your own, or anyone's for an admin

Connecting and disconnecting your own app need no role (main._RBAC_SELF_SERVICE):
a viewer can use prompts from their AI app too; saving one still needs editor
(checked in the save_prompt tool). Mounted BEFORE prompts.router, so
/api/prompts/connections is never read as a prompt id.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel

from auth import get_current_user
from db import get_db

from . import agent_tokens, oauth

router = APIRouter(tags=["prompts-oauth"])

_GONE = "This sign-in link has expired or was already used. Start again from your AI app."


class Decision(BaseModel):
    allow: bool


def _is_admin(user: dict) -> bool:
    from main import _ROLE_RANK
    return _ROLE_RANK.get(user.get("role") or "viewer", 0) >= _ROLE_RANK["admin"]


@router.get("/api/oauth/requests/{request_id}")
def get_request(request_id: str = Path(..., max_length=64), user: dict = Depends(get_current_user)):
    out = oauth.describe_request(request_id)
    if out is None:
        raise HTTPException(status_code=404, detail=_GONE)
    return out


@router.post("/api/oauth/requests/{request_id}/decision")
def decide(req: Decision, request_id: str = Path(..., max_length=64), user: dict = Depends(get_current_user)):
    redirect = oauth.decide(request_id, user, req.allow)
    if redirect is None:
        raise HTTPException(status_code=404, detail=_GONE)
    return {"redirect": redirect}


def _key_rows(org_id: str, user_id: str | None) -> list[dict]:
    where, args = "t.org_id = %s", [org_id]
    if user_id:
        where += " AND t.user_id = %s"
        args.append(user_id)
    with get_db() as conn:
        rows = conn.execute(
            "SELECT t.id, t.label, t.created_at, t.last_used_at, t.revoked_at, t.user_id, u.email, u.name "
            f"FROM prompt_agent_tokens t JOIN users u ON u.id = t.user_id WHERE {where} "
            "ORDER BY (t.revoked_at IS NOT NULL), t.created_at DESC LIMIT 200", tuple(args)).fetchall()
    return [dict(r) for r in rows]


def _row(r: dict, kind: str, me: str, everyone: bool) -> dict:
    out = {"id": r["id"], "kind": kind,
           "name": oauth.clean_name(r.get("client_name")) if kind == "app" else agent_tokens.clean_label(r.get("label")),
           "created_at": r["created_at"], "last_used_at": r["last_used_at"], "revoked_at": r["revoked_at"],
           "mine": r["user_id"] == me}
    if everyone:
        out["person"] = r.get("name") or r.get("email") or "A teammate"
    return out


@router.get("/api/prompts/connections")
def list_connections(all: bool = Query(default=False), user: dict = Depends(get_current_user)):
    everyone = bool(all)
    if everyone and not _is_admin(user):
        raise HTTPException(status_code=403, detail="Admin role required")
    only = None if everyone else user["sub"]
    rows = ([_row(r, "app", user["sub"], everyone) for r in oauth.list_connections(user["org_id"], only)]
            + [_row(r, "key", user["sub"], everyone) for r in _key_rows(user["org_id"], only)])
    rows.sort(key=lambda r: (r["revoked_at"] is not None, -(_ts(r["last_used_at"] or r["created_at"]))))
    return {"connections": rows}


def _ts(iso: str) -> float:
    from datetime import datetime
    try:
        return datetime.fromisoformat(iso).timestamp()
    except (TypeError, ValueError):
        return 0.0


@router.delete("/api/prompts/connections/{connection_id}")
def disconnect(connection_id: str = Path(..., max_length=64), user: dict = Depends(get_current_user)):
    only = None if _is_admin(user) else user["sub"]
    if connection_id.startswith("pat_"):
        where, args = "id = %s AND org_id = %s", [connection_id, user["org_id"]]
        if only:
            where += " AND user_id = %s"
            args.append(only)
        from db import log_audit
        from . import store
        with get_db() as conn:
            row = conn.execute(f"UPDATE prompt_agent_tokens SET revoked_at = COALESCE(revoked_at, %s) "
                               f"WHERE {where} RETURNING id, label", (store.now(), *args)).fetchone()
            if row is not None:
                log_audit(conn, user["sub"], user.get("email"), "REVOKE_PROMPT_AGENT_TOKEN", resource=row["id"],
                          detail=f"Agent connection '{row['label']}'", org_id=user["org_id"])
        ok = row is not None
    else:
        ok = oauth.disconnect(connection_id, user["org_id"], only, user)
    if not ok:
        raise HTTPException(status_code=404, detail="No connection like that")
    return {"ok": True}
