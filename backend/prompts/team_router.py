"""Teams for Prompts: join links, reset links, and sharing outside the company.

How a customer's people get in (decided 2026-12-14, no email service in production):

  * The first person signs up and is the admin of a new, empty company.
  * The admin copies a **join link** (POST /api/team/links) and pastes it into
    Slack or email. Anyone with it joins that company with the link's role,
    choosing their own password (POST /api/auth/invite/{token}). The admin picks
    how long a link lasts (7 or 30 days), how many people it lets in (25, 100 or
    250) and, optionally, the only email domain it accepts; they can turn one off.
  * Someone who already made an account of their own opens the link signed in
    and moves it in ("move"), allowed only while they're the only person in
    their old company. Their prompts and workflows come with them; their
    AI-app connections are turned off (those were signed in to the old company).
  * Forgot password: the admin makes a **reset link** for that person (one use, 24h).
  * Sharing outside the company (organizations.community_sharing) is off until
    an admin turns it on (PUT /api/team/sharing). Turning it off puts the
    company's public prompts and workflows back to team-only.

Only a link's sha256 is stored; the link itself is shown once, when it's made.
The /api/auth/invite routes are pre-login (the RBAC middleware exempts /api/auth/).
"""

from __future__ import annotations

import hashlib
import logging
import re
import secrets
import uuid
from datetime import datetime, timedelta
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request
from fastapi.responses import Response
from psycopg import errors as psycopg_errors
from pydantic import BaseModel, Field

from auth import create_token, get_current_user, hash_password, resolve_token_expiry_hours
import db as _db
import email_utils
from db import get_db, log_audit

from . import store

router = APIRouter(prefix="/api/team", tags=["team"])
invite_router = APIRouter(prefix="/api/auth/invite", tags=["team"])
# Pre-login email routes: is email on, and "forgot password".
email_router = APIRouter(prefix="/api/auth", tags=["team"])
log = logging.getLogger("arceo.team")

JOIN_DAYS = 7
JOIN_MAX_USES = 25
JOIN_DAY_CHOICES = (7, 30)
JOIN_USE_CHOICES = (25, 100, 250)
RESET_HOURS = 24
# A reset link someone asks for themselves (sent by email) lives an hour.
FORGOT_MINUTES = 60
FORGOT_PER_EMAIL_HOUR = 3
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
# Joining from one office: the per-IP cap on link use is generous (a whole team
# shares one address); each email and each link still has its own tighter cap.
INVITE_IP_MAX = 300
DEAD_LINK = "This link doesn't work any more. Ask your admin for a new one."


def _now() -> datetime:
    return datetime.utcnow()


def _iso(d: datetime) -> str:
    return d.isoformat()


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _admin(user: dict) -> str:
    from main import require_role
    require_role(user, "admin")
    return user.get("org_id")


def _display(conn, user_id: Optional[str]) -> Optional[str]:
    if not user_id:
        return None
    row = conn.execute("SELECT name, email FROM users WHERE id = %s", (user_id,)).fetchone()
    return (row["name"] or row["email"]) if row else None


def _new_link(conn, org_id: str, kind: str, created_by: str, *, role: Optional[str] = None,
              user_id: Optional[str] = None, note: Optional[str] = None, days: int = JOIN_DAYS,
              max_uses: int = JOIN_MAX_USES, email_domain: Optional[str] = None,
              minutes: Optional[int] = None) -> tuple[str, dict]:
    token = secrets.token_urlsafe(24)
    now = _now()
    expires = now + (timedelta(days=days) if kind == "join"
                     else timedelta(minutes=minutes) if minutes else timedelta(hours=RESET_HOURS))
    row = {
        "id": f"inv_{uuid.uuid4().hex[:16]}", "org_id": org_id, "token_hash": _hash(token), "kind": kind,
        "role": role, "user_id": user_id, "note": (note or "").strip()[:80] or None, "created_by": created_by,
        "created_at": _iso(now), "expires_at": _iso(expires),
        "max_uses": max_uses if kind == "join" else 1, "use_count": 0, "revoked_at": None,
        "email_domain": email_domain if kind == "join" else None,
    }
    conn.execute(
        "INSERT INTO team_invites (id, org_id, token_hash, kind, role, user_id, note, created_by, created_at, "
        "expires_at, max_uses, use_count, email_domain) VALUES (%(id)s, %(org_id)s, %(token_hash)s, %(kind)s, "
        "%(role)s, %(user_id)s, %(note)s, %(created_by)s, %(created_at)s, %(expires_at)s, %(max_uses)s, 0, "
        "%(email_domain)s)", row)
    return token, row


def _clean_domain(raw: Optional[str]) -> Optional[str]:
    """'@Acme.com ' -> 'acme.com'; empty -> None. Refuses anything that isn't a domain."""
    d = (raw or "").strip().lower().lstrip("@")
    if not d:
        return None
    if not re.match(r"^[a-z0-9-]+(\.[a-z0-9-]+)+$", d):
        raise HTTPException(status_code=400, detail="Enter a domain like acme.com.")
    return d


def _link_view(conn, r: dict) -> dict:
    now = _iso(_now())
    state = ("off" if r["revoked_at"] else "expired" if r["expires_at"] <= now
             else "full" if r["use_count"] >= r["max_uses"] else "active")
    return {"id": r["id"], "kind": r["kind"], "role": r["role"], "note": r["note"],
            "created_by": _display(conn, r["created_by"]), "created_at": r["created_at"],
            "expires_at": r["expires_at"], "use_count": r["use_count"], "max_uses": r["max_uses"], "state": state,
            "email_domain": r.get("email_domain")}


# ── admin: links ─────────────────────────────────────────────────────────

class LinkRequest(BaseModel):
    role: Literal["editor", "viewer"] = "editor"
    note: Optional[str] = None
    days: Literal[7, 30] = 7
    max_uses: Literal[25, 100, 250] = 25
    email_domain: Optional[str] = Field(default=None, max_length=120)


@router.get("/links")
def list_links(user: dict = Depends(get_current_user)):
    org_id = _admin(user)
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM team_invites WHERE org_id = %s AND kind = 'join' "
                            "ORDER BY created_at DESC LIMIT 50", (org_id,)).fetchall()
        return {"links": [_link_view(conn, dict(r)) for r in rows]}


@router.post("/links")
def create_link(req: LinkRequest, user: dict = Depends(get_current_user)):
    """A join link. The token is in this response only."""
    org_id = _admin(user)
    with get_db() as conn:
        domain = _clean_domain(req.email_domain)
        token, row = _new_link(conn, org_id, "join", user["sub"], role=req.role, note=req.note,
                               days=req.days, max_uses=req.max_uses, email_domain=domain)
        log_audit(conn, user["sub"], user.get("email"), "TEAM_LINK_CREATED", resource=row["id"],
                  detail=f"Join link for {req.role}s ({req.max_uses} people, {req.days} days"
                         + (f", @{domain} only" if domain else "") + ")", org_id=org_id)
        out = _link_view(conn, row)
    return {**out, "token": token}


@router.post("/links/{link_id}/revoke")
def revoke_link(link_id: str = Path(..., max_length=64), user: dict = Depends(get_current_user)):
    org_id = _admin(user)
    with get_db() as conn:
        n = conn.execute("UPDATE team_invites SET revoked_at = %s WHERE id = %s AND org_id = %s AND revoked_at IS NULL",
                         (_iso(_now()), link_id, org_id)).rowcount
        if not n:
            raise HTTPException(status_code=404, detail="Link not found")
        log_audit(conn, user["sub"], user.get("email"), "TEAM_LINK_REVOKED", resource=link_id, org_id=org_id)
    return {"ok": True}


@router.post("/{user_id}/reset-link")
def reset_link(user_id: str = Path(..., max_length=64), user: dict = Depends(get_current_user)):
    """A one-time link for a teammate to set a new password (there's no email to send one)."""
    org_id = _admin(user)
    with get_db() as conn:
        target = conn.execute("SELECT id, email, disabled_at FROM users WHERE id = %s AND org_id = %s",
                              (user_id, org_id)).fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="Teammate not found")
        if target["disabled_at"]:
            raise HTTPException(status_code=409, detail="This teammate's access is turned off. Turn it back on first.")
        # Only the newest reset link works.
        conn.execute("UPDATE team_invites SET revoked_at = %s WHERE org_id = %s AND kind = 'reset' "
                     "AND user_id = %s AND revoked_at IS NULL", (_iso(_now()), org_id, user_id))
        token, row = _new_link(conn, org_id, "reset", user["sub"], user_id=user_id)
        log_audit(conn, user["sub"], user.get("email"), "TEAM_RESET_LINK", resource=user_id,
                  detail=f"Password reset link for {target['email']}", org_id=org_id)
    return {"token": token, "expires_at": row["expires_at"], "email": target["email"]}


# ── admin: email invites ─────────────────────────────────────────────────

class EmailInvites(BaseModel):
    emails: list[str] = Field(..., min_length=1, max_length=250)
    role: Literal["editor", "viewer"] = "editor"
    days: Literal[7, 30] = 7
    email_domain: Optional[str] = Field(default=None, max_length=120)


@router.post("/invite-emails")
def email_invites(req: EmailInvites, user: dict = Depends(get_current_user)):
    """Email a join link to a list of people. One link for the batch, sized to it.
    People already on the team are skipped; bad or off-domain addresses are listed."""
    org_id = _admin(user)
    if not email_utils.email_configured():
        raise HTTPException(status_code=503, detail="Email isn't set up yet. Copy the link instead.")
    from main import check_rate_limit
    check_rate_limit(f"invite-emails:{org_id}", 20, 3600)
    domain = _clean_domain(req.email_domain)
    from auth import OPEN_DEMO_MARKER
    clean: list[str] = []
    invalid: list[str] = []
    for raw in req.emails:
        e = (raw or "").strip().strip(",;<>").lower()
        if not e:
            continue
        if (len(e) > 254 or not EMAIL_RE.match(e) or OPEN_DEMO_MARKER in e
                or (domain and not e.endswith("@" + domain))):
            invalid.append(raw.strip()[:254])
        elif e not in clean:
            clean.append(e)
    if not clean:
        raise HTTPException(status_code=400, detail="No emails to send to." if not invalid
                            else (f"Only @{domain} emails." if domain else "Check the email addresses."))
    with get_db() as conn:
        here = {r["e"] for r in conn.execute(
            "SELECT lower(email) AS e FROM users WHERE org_id = %s AND lower(email) = ANY(%s)", (org_id, clean)).fetchall()}
        to_send = [e for e in clean if e not in here]
        if not to_send:
            return {"sent": 0, "failed": [], "skipped": sorted(here), "invalid": invalid}
        token, row = _new_link(conn, org_id, "join", user["sub"], role=req.role, note="Emailed",
                               days=req.days, max_uses=len(to_send), email_domain=domain)
        company, inviter = _company(conn, org_id), _display(conn, user["sub"])
        log_audit(conn, user["sub"], user.get("email"), "TEAM_INVITES_EMAILED", resource=row["id"],
                  detail=f"Emailed a join link to {len(to_send)} people ({req.role}s, {req.days} days)", org_id=org_id)
    from .team_email import invite_email, link_url
    body = invite_email(company, inviter, link_url(token), req.days)
    results = email_utils.send_many([{"to": e, **body} for e in to_send])
    failed = [e for e, ok in zip(to_send, results) if not ok]
    if failed:
        log.warning("invite email: %d of %d failed for org %s", len(failed), len(to_send), org_id)
    return {"sent": len(to_send) - len(failed), "failed": failed, "skipped": sorted(here), "invalid": invalid}


# ── pre-login: is email on; forgot password ──────────────────────────────

@email_router.get("/email")
def email_status():
    """Whether the server sends email (the sign-in page shows "Forgot password?")."""
    return {"on": email_utils.email_configured()}


class ForgotRequest(BaseModel):
    email: str = Field(..., max_length=254)


@email_router.post("/forgot")
def forgot_password(req: ForgotRequest, request: Request):
    """Email a one-hour reset link. The answer is the same whether or not the email
    has an account, so it doesn't tell anyone who's a customer."""
    from main import check_auth_rate_limit, check_rate_limit
    email = req.email.strip().lower()
    check_auth_rate_limit(request, "")
    check_rate_limit(f"forgot-email:{email}", FORGOT_PER_EMAIL_HOUR, 3600)
    if not email_utils.email_configured():
        raise HTTPException(status_code=503, detail="Email isn't set up. Ask your admin for a reset link.")
    done = {"ok": True}
    from auth import OPEN_DEMO_MARKER
    if not EMAIL_RE.match(email) or OPEN_DEMO_MARKER in email:
        return done
    with _as_system(), get_db() as conn:
        u = conn.execute("SELECT id, email, org_id, disabled_at FROM users WHERE lower(email) = %s "
                         "ORDER BY created_at LIMIT 1", (email,)).fetchone()
        if not u or u["disabled_at"]:
            return done
        conn.execute("UPDATE team_invites SET revoked_at = %s WHERE org_id = %s AND kind = 'reset' "
                     "AND user_id = %s AND revoked_at IS NULL", (_iso(_now()), u["org_id"], u["id"]))
        token, _row = _new_link(conn, u["org_id"], "reset", u["id"], user_id=u["id"], minutes=FORGOT_MINUTES)
        log_audit(conn, u["id"], u["email"], "PASSWORD_RESET_EMAILED", detail="Asked for a reset link by email",
                  org_id=u["org_id"])
    from .team_email import link_url, reset_email
    ok, reason = email_utils.send_email(u["email"], **reset_email(link_url(token), FORGOT_MINUTES))
    if not ok:
        log.warning("reset email failed: %s", reason)
    return done


# ── admin: change someone's role ─────────────────────────────────────────

class RoleRequest(BaseModel):
    role: Literal["admin", "editor", "viewer"]


@router.put("/{user_id}/role")
def set_role(req: RoleRequest, user_id: str = Path(..., max_length=64), user: dict = Depends(get_current_user)):
    """Promote or demote a teammate. A company always keeps at least one active admin.

    The role is read from the database on every request (auth.get_current_user),
    so the change applies at once without signing anyone out."""
    org_id = _admin(user)
    with get_db() as conn:
        target = conn.execute("SELECT id, email, role, disabled_at FROM users WHERE id = %s AND org_id = %s",
                              (user_id, org_id)).fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="Teammate not found")
        if target["role"] == req.role:
            return {"id": user_id, "role": req.role}
        if target["role"] == "admin" and req.role != "admin" and not target["disabled_at"]:
            admins = conn.execute("SELECT count(*) AS n FROM users WHERE org_id = %s AND role = 'admin' "
                                  "AND disabled_at IS NULL", (org_id,)).fetchone()["n"]
            if admins <= 1:
                raise HTTPException(status_code=409, detail="Your team needs at least one admin. Make someone else admin first.")
        conn.execute("UPDATE users SET role = %s WHERE id = %s AND org_id = %s", (req.role, user_id, org_id))
        log_audit(conn, user["sub"], user.get("email"), "TEAM_ROLE", resource=user_id,
                  detail=f"{target['email']}: {target['role']} -> {req.role}", org_id=org_id)
    return {"id": user_id, "role": req.role}


# ── admin: the company's name (shown on invite links) ───────────────────

class CompanyName(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)


@router.get("/company")
def get_company(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        return {"name": _company(conn, user.get("org_id")), "community": store.community_on(user.get("org_id"))}


@router.put("/company")
def set_company(req: CompanyName, user: dict = Depends(get_current_user)):
    org_id = _admin(user)
    name = " ".join(req.name.split())
    if not name:
        raise HTTPException(status_code=400, detail="Enter your company's name.")
    with get_db() as conn:
        conn.execute("UPDATE organizations SET name = %s WHERE id = %s", (name, org_id))
        log_audit(conn, user["sub"], user.get("email"), "TEAM_RENAMED", detail=f"Company name: {name}", org_id=org_id)
    return {"name": name}


# ── admin: export everything, delete the company ─────────────────────────

_EXPORT_PROMPT_COLS = ("id", "title", "description", "use_case", "body", "variables", "tools", "model",
                       "visibility", "status", "author_name", "use_count", "created_at", "updated_at")


@router.get("/export")
def export_company(format: Literal["json", "csv"] = Query("json"), user: dict = Depends(get_current_user)):
    """Everything the company has here, for the admin to keep or move: prompts (and
    their saved versions), workflows, comparisons and people. Drafts stay private
    to their authors, so only the admin's own drafts are included. CSV is the
    prompts alone, one row each."""
    org_id = _admin(user)
    with get_db() as conn:
        # Admins see every group's prompts; other people's drafts stay theirs.
        rule, rule_args = store.prompt_rule(conn=conn)
        prompts = [store.hydrate(r) for r in conn.execute(
            f"SELECT {', '.join(_EXPORT_PROMPT_COLS)} FROM prompts p WHERE p.org_id = %s AND {rule} "
            "ORDER BY p.created_at", (org_id, *rule_args)).fetchall()]
        ids = [p["id"] for p in prompts]
        versions = [dict(r) for r in conn.execute(
            "SELECT prompt_id, version, title, body, created_at FROM prompt_versions "
            "WHERE org_id = %s AND prompt_id = ANY(%s) ORDER BY prompt_id, version", (org_id, ids)).fetchall()]
        # Workflows have no groups (no group_id column): the draft rule alone.
        wf_rule, wf_args = store.draft_rule()
        workflows = [store.hydrate(r) for r in conn.execute(
            f"SELECT id, title, description, steps, visibility, status, author_name, created_at, updated_at "
            f"FROM prompt_workflows p WHERE p.org_id = %s AND {wf_rule} ORDER BY p.created_at",
            (org_id, *wf_args)).fetchall()]
        battles = [dict(r) for r in conn.execute(
            "SELECT id, title, task, model, status, created_at FROM battles WHERE org_id = %s ORDER BY created_at",
            (org_id,)).fetchall()]
        people = [dict(r) for r in conn.execute(
            "SELECT name, email, role, disabled_at IS NULL AS active, created_at FROM users WHERE org_id = %s "
            "ORDER BY created_at", (org_id,)).fetchall()]
        company = _company(conn, org_id)
        log_audit(conn, user["sub"], user.get("email"), "TEAM_EXPORT", detail=f"Exported ({format})", org_id=org_id)
    stamp = _now().strftime("%Y-%m-%d")
    if format == "csv":
        import csv
        import io
        buf = io.StringIO()
        w = csv.writer(buf)
        cols = [c for c in _EXPORT_PROMPT_COLS if c not in ("variables", "tools")]
        w.writerow(cols)
        for p in prompts:
            # A cell starting with = + - @ runs as a formula in a spreadsheet.
            w.writerow([("'" + v) if isinstance(v, str) and v[:1] in ("=", "+", "-", "@") else v
                        for v in (p.get(c) for c in cols)])
        return Response(buf.getvalue(), media_type="text/csv",
                        headers={"Content-Disposition": f'attachment; filename="arceo-prompts-{stamp}.csv"'})
    import json
    body = {"company": company, "exported_at": _iso(_now()), "prompts": prompts, "prompt_versions": versions,
            "workflows": workflows, "comparisons": battles, "people": people}
    return Response(json.dumps(body, default=str, indent=1), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="arceo-export-{stamp}.json"'})


class DeleteCompany(BaseModel):
    confirm: str = Field(..., max_length=200)


@router.post("/company/delete")
def delete_company(req: DeleteCompany, user: dict = Depends(get_current_user)):
    """Delete the company and everything in it, now: prompts, versions, workflows,
    comparisons, people, links, AI-app connections. Type the company's name to
    confirm. The audit trail (who did what, when) is append-only and stays."""
    org_id = _admin(user)
    from db import DEFAULT_ORG_ID
    if org_id == DEFAULT_ORG_ID:
        raise HTTPException(status_code=403, detail="This workspace can't be deleted.")
    with get_db() as conn:
        name = _company(conn, org_id)
    if " ".join(req.confirm.split()).lower() != " ".join(name.split()).lower():
        raise HTTPException(status_code=400, detail=f'Type "{name}" to confirm.')
    from jobs.purge_demo_orgs import org_tables
    with _as_system(), get_db() as conn:
        log_audit(conn, user["sub"], user.get("email"), "COMPANY_DELETED",
                  detail=f"Deleted company {name} and all its data", org_id=org_id)
        for table in org_tables(conn):
            conn.execute(f"DELETE FROM {table} WHERE org_id = %s", (org_id,))
        conn.execute("DELETE FROM organizations WHERE id = %s", (org_id,))
    return {"deleted": True}


# ── admin: sharing outside the company ───────────────────────────────────

class SharingRequest(BaseModel):
    community: bool


@router.get("/sharing")
def get_sharing(user: dict = Depends(get_current_user)):
    return {"community": store.community_on(user.get("org_id"))}


@router.put("/sharing")
def set_sharing(req: SharingRequest, user: dict = Depends(get_current_user)):
    org_id = _admin(user)
    downgraded = 0
    with get_db() as conn:
        conn.execute("UPDATE organizations SET community_sharing = %s WHERE id = %s", (req.community, org_id))
        if not req.community:
            # Everything this company shared with everyone goes back to just the team.
            downgraded = conn.execute("UPDATE prompts SET visibility = 'org' WHERE org_id = %s AND visibility = 'public'",
                                      (org_id,)).rowcount
            downgraded += conn.execute("UPDATE prompt_workflows SET visibility = 'org' WHERE org_id = %s "
                                       "AND visibility = 'public'", (org_id,)).rowcount
        log_audit(conn, user["sub"], user.get("email"), "TEAM_SHARING",
                  detail=f"Sharing outside the company {'on' if req.community else 'off'}"
                         + (f"; {downgraded} back to team-only" if downgraded else ""), org_id=org_id)
    from . import similarity
    similarity.invalidate()
    return {"community": req.community, "now_team_only": downgraded}


# ── groups inside the company (0023) ─────────────────────────────────────
# Admins make groups (Sales, Support...) and choose who is in them. A prompt
# shared with a group is seen by its members, its author and admins
# (store.prompt_rule). Everyone signed in can list the groups THEY are in, and
# who else is in them; admins get every group. Writes are admin-only twice over:
# _admin here, and main._RBAC_ADMIN_PREFIXES for every write under /api/team.
# Paths stay under /groups/ so they never look like main.py's /{user_id}/... ones.

class GroupNameRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)


class GroupMembersRequest(BaseModel):
    user_ids: list[str] = Field(default_factory=list, max_length=500)


def _group_name(raw: str) -> str:
    # The unique index ignores case and outer spaces; inner runs of spaces are
    # squeezed here so "Sales  team" and "Sales team" are one name too.
    name = " ".join(raw.split())
    if not name:
        raise HTTPException(status_code=400, detail="Give the group a name.")
    return name


def _taken(name: str) -> HTTPException:
    return HTTPException(status_code=409, detail=f'There\'s already a group called "{name}".')


def _group_row(conn, org_id: str, group_id: str) -> dict:
    row = conn.execute("SELECT id, name, created_at FROM prompt_groups WHERE id = %s AND org_id = %s",
                       (group_id, org_id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Group not found")
    return dict(row)


def _groups_view(conn, org_id: str, viewer: str, is_admin: bool, only: Optional[str] = None) -> list[dict]:
    """Every group in the company (admins) or just the viewer's own, each with
    its people (removed people left out) and how many prompts are shared with it."""
    groups = conn.execute(
        "SELECT id, name, created_at FROM prompt_groups WHERE org_id = %s"
        + (" AND id = %s" if only else "") + " ORDER BY lower(name)",
        (org_id, only) if only else (org_id,)).fetchall()
    people = conn.execute(
        "SELECT m.group_id, u.id, u.name, u.email FROM prompt_group_members m "
        "JOIN users u ON u.id = m.user_id AND u.org_id = m.org_id "
        "WHERE m.org_id = %s AND u.disabled_at IS NULL ORDER BY lower(COALESCE(u.name, u.email))",
        (org_id,)).fetchall()
    counts = {r["group_id"]: r["n"] for r in conn.execute(
        "SELECT group_id, COUNT(*) AS n FROM prompts WHERE org_id = %s AND visibility = 'group' "
        "AND group_id IS NOT NULL GROUP BY group_id", (org_id,)).fetchall()}
    by_group: dict[str, list[dict]] = {}
    for p in people:
        by_group.setdefault(p["group_id"], []).append(
            {"id": p["id"], "name": p["name"] or p["email"], "is_self": p["id"] == viewer})
    out = []
    for g in groups:
        members = by_group.get(g["id"], [])
        mine = any(m["is_self"] for m in members)
        if not is_admin and not mine:
            continue
        out.append({"id": g["id"], "name": g["name"], "created_at": g["created_at"], "members": members,
                    "prompt_count": counts.get(g["id"], 0), "mine": mine})
    return out


@router.get("/groups")
def list_groups(user: dict = Depends(get_current_user)):
    viewer = user.get("sub")
    with get_db() as conn:
        org_id, is_admin, _ = store._viewer_access(viewer, conn)
        if not org_id:
            return {"groups": [], "is_admin": False}
        return {"groups": _groups_view(conn, org_id, viewer, is_admin), "is_admin": is_admin}


@router.post("/groups")
def create_group(req: GroupNameRequest, user: dict = Depends(get_current_user)):
    org_id = _admin(user)
    name = _group_name(req.name)
    gid = store.new_id("grp")
    try:
        with get_db() as conn:
            conn.execute("INSERT INTO prompt_groups (id, org_id, name, created_by, created_at) "
                         "VALUES (%s, %s, %s, %s, %s)", (gid, org_id, name, user["sub"], store.now()))
            log_audit(conn, user["sub"], user.get("email"), "TEAM_GROUP_CREATED", resource=gid,
                      detail=name, org_id=org_id)
    except psycopg_errors.UniqueViolation:
        raise _taken(name)
    with get_db() as conn:
        return _groups_view(conn, org_id, user["sub"], True, only=gid)[0]


@router.patch("/groups/{group_id}")
def rename_group(req: GroupNameRequest, group_id: str = Path(..., max_length=80),
                 user: dict = Depends(get_current_user)):
    org_id = _admin(user)
    name = _group_name(req.name)
    try:
        with get_db() as conn:
            _group_row(conn, org_id, group_id)
            conn.execute("UPDATE prompt_groups SET name = %s, updated_at = %s WHERE id = %s AND org_id = %s",
                         (name, store.now(), group_id, org_id))
            log_audit(conn, user["sub"], user.get("email"), "TEAM_GROUP_RENAMED", resource=group_id,
                      detail=name, org_id=org_id)
    except psycopg_errors.UniqueViolation:
        raise _taken(name)
    with get_db() as conn:
        return _groups_view(conn, org_id, user["sub"], True, only=group_id)[0]


@router.put("/groups/{group_id}/members")
def set_group_members(req: GroupMembersRequest, group_id: str = Path(..., max_length=80),
                      user: dict = Depends(get_current_user)):
    """Replace who is in the group with exactly these people (a checklist saves
    as one call). Everyone must be a current member of this company."""
    org_id = _admin(user)
    wanted = list(dict.fromkeys(req.user_ids))
    with get_db() as conn:
        _group_row(conn, org_id, group_id)
        if wanted:
            found = {r["id"] for r in conn.execute(
                "SELECT id FROM users WHERE org_id = %s AND disabled_at IS NULL AND id = ANY(%s)",
                (org_id, wanted)).fetchall()}
            if len(found) != len(wanted):
                raise HTTPException(status_code=400, detail="Only people on your team can be in a group.")
        conn.execute("DELETE FROM prompt_group_members WHERE group_id = %s AND org_id = %s", (group_id, org_id))
        ts = store.now()
        for uid in wanted:
            conn.execute("INSERT INTO prompt_group_members (group_id, user_id, org_id, added_by, added_at) "
                         "VALUES (%s, %s, %s, %s, %s)", (group_id, uid, org_id, user["sub"], ts))
        log_audit(conn, user["sub"], user.get("email"), "TEAM_GROUP_MEMBERS", resource=group_id,
                  detail=f"{len(wanted)} people", org_id=org_id)
        return _groups_view(conn, org_id, user["sub"], True, only=group_id)[0]


@router.delete("/groups/{group_id}")
def delete_group(group_id: str = Path(..., max_length=80), user: dict = Depends(get_current_user)):
    """Delete a group. Its prompts go back to being their authors' drafts (the
    Team page warns with the count first), and its member list goes with it."""
    org_id = _admin(user)
    with get_db() as conn:
        g = _group_row(conn, org_id, group_id)
        unshared = conn.execute(
            "UPDATE prompts SET status = 'draft', visibility = 'private', group_id = NULL, updated_at = %s "
            "WHERE org_id = %s AND group_id = %s", (store.now(), org_id, group_id)).rowcount
        conn.execute("DELETE FROM prompt_group_members WHERE group_id = %s AND org_id = %s", (group_id, org_id))
        conn.execute("DELETE FROM prompt_groups WHERE id = %s AND org_id = %s", (group_id, org_id))
        log_audit(conn, user["sub"], user.get("email"), "TEAM_GROUP_DELETED", resource=group_id,
                  detail=f"{g['name']}; {unshared} prompts back to drafts", org_id=org_id)
    from . import similarity
    similarity.invalidate()
    return {"deleted": group_id, "prompts_unshared": unshared}


# ── pre-login: open a link ───────────────────────────────────────────────

class _as_system:
    """Links are read before sign-in, and a move writes to two companies, so these
    routes run in the system context (RLS-wise) whatever a signed-in caller's
    company is. Every query below names the org it touches."""

    def __enter__(self):
        self._t = (_db.current_org.set("system"), _db.current_user.set(None))

    def __exit__(self, *exc):
        _db.current_org.reset(self._t[0])
        _db.current_user.reset(self._t[1])
        return False


def _live_link(conn, token: str) -> dict:
    row = conn.execute("SELECT * FROM team_invites WHERE token_hash = %s", (_hash(token or ""),)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail=DEAD_LINK)
    row = dict(row)
    if row["revoked_at"] or row["expires_at"] <= _iso(_now()) or row["use_count"] >= row["max_uses"]:
        raise HTTPException(status_code=410, detail=DEAD_LINK)
    return row


def _company(conn, org_id: str) -> str:
    row = conn.execute("SELECT name FROM organizations WHERE id = %s", (org_id,)).fetchone()
    return (row["name"] if row else None) or "your team"


def _signed_in(request: Request) -> Optional[dict]:
    if not request.headers.get("Authorization", "").startswith("Bearer "):
        return None
    try:
        return get_current_user(request)
    except HTTPException:
        return None


@invite_router.get("/{token}")
def open_link(request: Request, token: str = Path(..., max_length=128)):
    """What the join page shows. Nothing about the company beyond its name and who invited."""
    with _as_system(), get_db() as conn:
        row = _live_link(conn, token)
        out = {"kind": row["kind"], "company": _company(conn, row["org_id"]),
               "invited_by": _display(conn, row["created_by"]), "role": row["role"],
               "email_domain": row.get("email_domain")}
        if row["kind"] == "reset":
            u = conn.execute("SELECT email FROM users WHERE id = %s", (row["user_id"],)).fetchone()
            out["email"] = u["email"] if u else None
        me = _signed_in(request)
        if me and row["kind"] == "join":
            out["signed_in_as"] = me.get("email")
            out["already_member"] = me.get("org_id") == row["org_id"]
            out["can_move"] = not out["already_member"] and _solo(conn, me)
    return out


def _solo(conn, me: dict) -> bool:
    n = conn.execute("SELECT count(*) AS n FROM users WHERE org_id = %s AND disabled_at IS NULL AND id <> %s",
                     (me.get("org_id"), me.get("sub"))).fetchone()["n"]
    return n == 0


class UseLink(BaseModel):
    email: Optional[str] = None
    name: Optional[str] = None
    password: Optional[str] = None
    move: bool = False


def _take(conn, row: dict) -> None:
    """Count one use; refuses if the link died since it was read (two people racing the last use)."""
    ok = conn.execute(
        "UPDATE team_invites SET use_count = use_count + 1 WHERE id = %s AND revoked_at IS NULL "
        "AND use_count < max_uses AND expires_at > %s", (row["id"], _iso(_now()))).rowcount
    if not ok:
        raise HTTPException(status_code=410, detail=DEAD_LINK)


def _session(conn, user_id: str) -> dict:
    u = conn.execute("SELECT * FROM users WHERE id = %s", (user_id,)).fetchone()
    tv = int(u["token_version"] or 0)
    token = create_token(u["id"], u["email"], u["role"], u["org_id"], token_version=tv,
                         expiry_hours=resolve_token_expiry_hours(conn, u["org_id"]))
    ws = conn.execute("SELECT workspace FROM organizations WHERE id = %s", (u["org_id"],)).fetchone()
    return {"token": token, "user": {"id": u["id"], "email": u["email"], "name": u["name"], "role": u["role"],
                                     "org_id": u["org_id"], "workspace": (ws or {}).get("workspace") or "prompts"}}


@invite_router.post("/{token}")
def use_link(req: UseLink, request: Request, token: str = Path(..., max_length=128)):
    """Join, move in, or reset a password with a link.

    Rate limits: a whole office joins from one IP, so a live link isn't held to the
    tight per-IP sign-in budget. Each link (twice its size per window) and each
    email keep their own caps, and the IP has a generous ceiling. A dead or made-up
    link counts against the normal per-IP sign-in budget, so guessing links still
    hits the tight limit."""
    from main import (RATE_LIMIT_AUTH_MAX, RATE_LIMIT_AUTH_WINDOW, check_auth_rate_limit,
                      check_rate_limit, client_ip)
    ip = client_ip(request)
    check_rate_limit(f"invite-ip:{ip}", INVITE_IP_MAX, RATE_LIMIT_AUTH_WINDOW)
    with _as_system(), get_db() as conn:
        try:
            row = _live_link(conn, token)
        except HTTPException:
            check_auth_rate_limit(request, "")
            raise
        check_rate_limit(f"invite-link:{row['id']}", max(50, 2 * int(row["max_uses"] or 1)), RATE_LIMIT_AUTH_WINDOW)
        if req.email:
            check_rate_limit(f"auth-email:{req.email.strip().lower()}", RATE_LIMIT_AUTH_MAX, RATE_LIMIT_AUTH_WINDOW)
        if row["kind"] == "reset":
            return _reset(conn, row, req)
        if req.move:
            return _move(conn, row, request)
        return _join(conn, row, req)


def _check_password(pw: Optional[str]) -> str:
    if not pw or len(pw) < 8:
        raise HTTPException(status_code=400, detail="Use at least 8 characters for your password.")
    return pw


def _reset(conn, row: dict, req: UseLink) -> dict:
    pw = _check_password(req.password)
    _take(conn, row)
    u = conn.execute("SELECT id, email, org_id, disabled_at FROM users WHERE id = %s AND org_id = %s",
                     (row["user_id"], row["org_id"])).fetchone()
    if not u or u["disabled_at"]:
        raise HTTPException(status_code=410, detail=DEAD_LINK)
    # New password, and every old session ends.
    conn.execute("UPDATE users SET password_hash = %s, token_version = COALESCE(token_version, 0) + 1 WHERE id = %s",
                 (hash_password(pw), u["id"]))
    log_audit(conn, u["id"], u["email"], "PASSWORD_RESET", detail="Set a new password from a reset link",
              org_id=u["org_id"])
    return _session(conn, u["id"])


def _join(conn, row: dict, req: UseLink) -> dict:
    import re
    email = (req.email or "").strip().lower()
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(status_code=400, detail="Enter a valid email address.")
    domain = row.get("email_domain")
    if domain and not email.endswith("@" + domain):
        raise HTTPException(status_code=403, detail=f"This link is for @{domain} emails only.")
    from auth import OPEN_DEMO_MARKER
    if OPEN_DEMO_MARKER in email:
        raise HTTPException(status_code=400, detail="Use a different email address.")
    pw = _check_password(req.password)
    if conn.execute("SELECT 1 FROM users WHERE lower(email) = %s", (email,)).fetchone():
        hash_password(pw)   # same time as the create path (see signup)
        raise HTTPException(status_code=409, detail=(
            "That email already has an Arceo account. Sign in with it, then open this link again to move it in."))
    _take(conn, row)
    uid = str(uuid.uuid4())
    name = (req.name or "").strip()[:80] or email.split("@")[0]
    conn.execute(
        "INSERT INTO users (id, email, password_hash, name, role, org_id, created_at) VALUES (%s, %s, %s, %s, %s, %s, %s)",
        (uid, email, hash_password(pw), name, row["role"] or "viewer", row["org_id"], _iso(_now())))
    log_audit(conn, uid, email, "TEAM_JOINED", resource=row["id"],
              detail=f"Joined as {row['role']} with a link from {_display(conn, row['created_by'])}", org_id=row["org_id"])
    return _session(conn, uid)


def _move(conn, row: dict, request: Request) -> dict:
    me = _signed_in(request)
    if not me:
        raise HTTPException(status_code=401, detail="Sign in first, then open the link again.")
    old_org, uid = me.get("org_id"), me.get("sub")
    if old_org == row["org_id"]:
        raise HTTPException(status_code=409, detail="You're already on this team.")
    domain = row.get("email_domain")
    if domain and not (me.get("email") or "").lower().endswith("@" + domain):
        raise HTTPException(status_code=403, detail=f"This link is for @{domain} emails only.")
    if not _solo(conn, me):
        raise HTTPException(status_code=409, detail=(
            "Your account belongs to a company with other people in it, so it can't move. "
            "Join with a different email, or ask your admin."))
    _take(conn, row)
    new_org, ts = row["org_id"], _iso(_now())
    # Their own prompts and workflows come with them, still theirs (drafts stay drafts).
    for table in ("prompts", "prompt_workflows"):
        conn.execute(f"UPDATE {table} SET org_id = %s WHERE org_id = %s AND author_id = %s", (new_org, old_org, uid))
    conn.execute("UPDATE prompt_versions SET org_id = %s WHERE org_id = %s AND prompt_id IN "
                 "(SELECT id FROM prompts WHERE org_id = %s AND author_id = %s)", (new_org, old_org, new_org, uid))
    # Public prompts follow the new company's sharing rule.
    if not store.community_on(new_org):
        conn.execute("UPDATE prompts SET visibility = 'org' WHERE org_id = %s AND author_id = %s AND visibility = 'public'",
                     (new_org, uid))
    # AI apps were signed in to the old company: they reconnect.
    conn.execute("UPDATE prompt_oauth_connections SET revoked_at = %s WHERE user_id = %s AND revoked_at IS NULL", (ts, uid))
    conn.execute("UPDATE prompt_agent_tokens SET revoked_at = %s WHERE user_id = %s AND revoked_at IS NULL", (ts, uid))
    conn.execute("UPDATE users SET org_id = %s, role = %s, token_version = COALESCE(token_version, 0) + 1 WHERE id = %s",
                 (new_org, row["role"] or "viewer", uid))
    log_audit(conn, uid, me.get("email"), "TEAM_JOINED", resource=row["id"],
              detail=f"Moved their account in as {row['role']}", org_id=new_org)
    from . import similarity
    similarity.invalidate()
    return _session(conn, uid)
