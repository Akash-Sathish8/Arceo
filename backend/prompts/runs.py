"""The run log: every time a library prompt reaches an AI (step 1 of the rating plan).

  log_run      one row in prompt_runs: who ran which prompt, when, through which
               app, and (when it came from a search) which search and position.
  log_search   one row in prompt_searches: the prompt ids find_prompts showed.
  fingerprint  a keyed one-way hash of the filled-in prompt text, so two runs
               with the same values can be matched without keeping the values.
  behavior     a pure function over one person's runs: which runs look like they
               failed (a retry or a switch soon after) or worked (a comeback on a
               later day). Nothing here is stored or used for ranking yet.

Privacy: no prompt text, filled-in values, search words or AI output are stored.
A lost row is logged and skipped; it never fails the call that made the run
(same rule as sends.count_use).
"""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Iterable, Optional

from db import get_db

from . import store

logger = logging.getLogger("arceo.prompts.runs")

SOURCES = ("mcp_tool", "mcp_command", "mcp_sent", "web")
VIAS = ("oauth", "key", "web")

# How long after a search a run still counts as coming from it.
SEARCH_LINK_WINDOW = timedelta(minutes=10)
# The same prompt with the same values again within this long: the first run didn't work.
RETRY_WINDOW = timedelta(minutes=10)
# A different prompt from the same search within this long: the first one didn't work.
SWITCH_WINDOW = timedelta(minutes=10)
# How many recent searches log_run looks through for the run's prompt.
RECENT_SEARCHES = 5
APP_MAX = 60


# ── fingerprint ──────────────────────────────────────────────────────────

def _fingerprint_key() -> bytes:
    from auth import SECRET_KEY  # lazy: auth pulls in the app's settings
    return hashlib.sha256(b"arceo-prompt-run-fingerprint:" + SECRET_KEY.encode()).digest()


def fingerprint(text: Optional[str]) -> Optional[str]:
    """Same filled-in text, same code; the text can't be read back from it.

    Keyed (HMAC) so someone holding only the database can't guess values by
    hashing candidates themselves: the prompt body is known, and a blank like
    {{name}} has few likely values. Changing JWT_SECRET changes every code,
    which only matters for runs that straddle the change."""
    if text is None:
        return None
    return hmac.new(_fingerprint_key(), text.encode("utf-8"), hashlib.sha256).hexdigest()[:32]


# ── writing ──────────────────────────────────────────────────────────────

def log_search(org_id: str, user_id: str, prompt_ids: Iterable[str]) -> None:
    """Remember which prompts a find_prompts call showed, in order. Nothing shown, nothing logged."""
    ids = [i for i in dict.fromkeys(prompt_ids) if i]
    if not ids:
        return
    try:
        with get_db() as conn:
            conn.execute(
                "INSERT INTO prompt_searches (id, org_id, user_id, result_ids, created_at) "
                "VALUES (%s, %s, %s, %s, %s)",
                (store.new_id("psr"), org_id, user_id, json.dumps(ids), store.now()))
    except Exception as e:  # noqa: BLE001 - a lost search row must not fail find_prompts
        logger.warning("prompt search log skipped (%s)", type(e).__name__)


def _from_search(conn, org_id: str, user_id: str, prompt_id: str, at: datetime) -> tuple[Optional[str], Optional[int]]:
    """The newest search in the last SEARCH_LINK_WINDOW that showed this prompt, and its 1-based position."""
    rows = conn.execute(
        "SELECT id, result_ids FROM prompt_searches WHERE org_id = %s AND user_id = %s AND created_at >= %s "
        "ORDER BY created_at DESC, id DESC LIMIT %s",
        (org_id, user_id, (at - SEARCH_LINK_WINDOW).isoformat(), RECENT_SEARCHES)).fetchall()
    for r in rows:
        try:
            ids = json.loads(r["result_ids"] or "[]")
        except ValueError:
            continue
        if prompt_id in ids:
            return r["id"], ids.index(prompt_id) + 1
    return None, None


def log_run(org_id: Optional[str], user_id: Optional[str], prompt: Optional[dict], source: str, via: str,
            app: Optional[str] = None, text: Optional[str] = None) -> Optional[str]:
    """Record one run of `prompt` (a store.get_prompt row). Returns the run id, or None if nothing was logged.

    `text` is the filled-in prompt the AI got; only its fingerprint is kept. The web
    app never sends filled-in values, so web runs have no fingerprint."""
    if not (org_id and user_id and prompt and prompt.get("id")):
        return None
    if source not in SOURCES or via not in VIAS:
        raise ValueError(f"unknown run source/via: {source}/{via}")
    try:
        now = datetime.utcnow()
        run_id = store.new_id("run")
        with get_db() as conn:
            search_id, rank = _from_search(conn, org_id, user_id, prompt["id"], now)
            conn.execute(
                "INSERT INTO prompt_runs (id, org_id, user_id, prompt_id, version, source, app, via, "
                "fingerprint, search_id, search_rank, created_at) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                (run_id, org_id, user_id, prompt["id"], int(prompt.get("published_version") or 0), source,
                 (" ".join((app or "").split())[:APP_MAX] or None), via, fingerprint(text),
                 search_id, rank, now.isoformat()))
        return run_id
    except Exception as e:  # noqa: BLE001 - a lost run must not fail the call that made it
        logger.warning("prompt run log skipped (%s)", type(e).__name__)
        return None


# ── reading behaviour ────────────────────────────────────────────────────

@dataclass(frozen=True)
class Signal:
    run_id: str
    kind: str      # retry | switch | comeback
    worked: bool   # what the signal says about run_id: False for retry/switch, True for comeback


def _at(run: dict) -> datetime:
    v = run["created_at"]
    return v if isinstance(v, datetime) else datetime.fromisoformat(v)


def _same_values(a: dict, b: dict) -> bool:
    return bool(a.get("fingerprint")) and a.get("fingerprint") == b.get("fingerprint")


def behavior(runs: Iterable[dict]) -> list[Signal]:
    """One person's runs in, at most one signal per run out. Pure: no database.

    For each run, looking only at what that person did next:
      retry     their next run of the SAME prompt, within RETRY_WINDOW, had the same
                filled-in values (same fingerprint). The first run didn't do the job.
                (Same prompt, different values = working through a list: no signal.)
      switch    their very next run was a DIFFERENT prompt from the same search,
                within SWITCH_WINDOW. They gave up on the first one.
      comeback  their next run of the same prompt was on a later day (UTC), and not
                with the exact same values. People don't come back to prompts that
                failed them.
    One signal per run, in that order of precedence. A run nobody followed up gets none."""
    ordered = sorted(runs, key=lambda r: (_at(r), r["id"]))
    out: list[Signal] = []
    for i, run in enumerate(ordered):
        t = _at(run)
        later = ordered[i + 1:]
        same_prompt = next((r for r in later if r["prompt_id"] == run["prompt_id"]), None)
        if same_prompt is not None and _at(same_prompt) - t <= RETRY_WINDOW and _same_values(run, same_prompt):
            out.append(Signal(run["id"], "retry", False))
            continue
        nxt = later[0] if later else None
        if (nxt is not None and nxt["prompt_id"] != run["prompt_id"] and run.get("search_id")
                and nxt.get("search_id") == run["search_id"] and _at(nxt) - t <= SWITCH_WINDOW):
            out.append(Signal(run["id"], "switch", False))
            continue
        if (same_prompt is not None and _at(same_prompt).date() > t.date()
                and not _same_values(run, same_prompt)):
            out.append(Signal(run["id"], "comeback", True))
    return out


def runs_for_user(org_id: str, user_id: str, since: Optional[datetime] = None) -> list[dict]:
    """One person's runs, oldest first: what behavior() reads."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, prompt_id, version, source, app, via, fingerprint, search_id, search_rank, created_at "
            "FROM prompt_runs WHERE org_id = %s AND user_id = %s AND created_at >= %s "
            "ORDER BY created_at, id",
            (org_id, user_id, (since or datetime(1970, 1, 1)).isoformat())).fetchall()
    return [dict(r) for r in rows]
