"""POST /api/site/lead: the website's contact form (demo requests and security
questions) stores each message here, so none is lost to log retention.

Called server-to-server by website/app/api/demo-request. Auth is a shared
secret in X-Site-Secret (SITE_LEAD_SECRET on both Vercel projects); unset = 503.
"""
from __future__ import annotations

import hmac
import logging
import os
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

import db as _db
from db import get_db

log = logging.getLogger("arceo.site")
router = APIRouter(prefix="/api/site")


class Lead(BaseModel):
    topic: Literal["demo", "security"] = "demo"
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=200)
    company: Optional[str] = Field(default=None, max_length=160)
    role: Optional[str] = Field(default=None, max_length=120)
    message: Optional[str] = Field(default=None, max_length=4000)
    emailed: bool = False


@router.post("/lead")
def store_lead(lead: Lead, x_site_secret: str = Header(default="")):
    secret = os.environ.get("SITE_LEAD_SECRET", "")
    if not secret:
        raise HTTPException(status_code=503, detail="Lead storage is off.")
    if not hmac.compare_digest(x_site_secret.encode(), secret.encode()):
        raise HTTPException(status_code=401, detail="Not allowed.")
    lead_id = uuid.uuid4().hex
    t = _db.current_org.set("system")
    try:
        with get_db() as conn:
            conn.execute(
                "INSERT INTO site_leads (id, created_at, topic, name, email, company, role, message, emailed) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
                (lead_id, datetime.now(timezone.utc).isoformat(), lead.topic, lead.name.strip(),
                 lead.email.strip(), lead.company, lead.role, lead.message, lead.emailed))
    finally:
        _db.current_org.reset(t)
    log.info("site lead stored id=%s topic=%s", lead_id, lead.topic)
    return {"ok": True, "id": lead_id}
