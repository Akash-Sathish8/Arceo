"""HTTP surface for the prompt library.

  /api/prompts/*         signed in: score, fix, CRUD, publish, fork, QA,
                         private compare, use counter, QA budget
  /api/public/prompts/*  unauthenticated, read-only (plus the website's live
                         score box and the public use counter, both IP-limited)
"""

from __future__ import annotations

import os
import statistics
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

import shared_state
from analysis.spend_forecast import load_defaults, price_call
from auth import get_current_user
from db import get_db

from . import agent_try, ai_check, qa, runs, similarity, store
from .cost import default_models, score_cost
from .danger import score_danger
from .fixer import fix_prompt
from .template import VariableSpec, variables_in

router = APIRouter(prefix="/api/prompts", tags=["prompts"])
public_router = APIRouter(prefix="/api/public", tags=["prompts-public"])

# Scoring can make up to one free count_tokens call per Anthropic model, so it
# gets its own budget rather than riding the general API limit.
RATE_LIMIT_SCORE_MAX = int(os.getenv("RATE_LIMIT_PROMPT_SCORE_MAX", "60"))
RATE_LIMIT_SCORE_WINDOW = int(os.getenv("RATE_LIMIT_PROMPT_SCORE_WINDOW", "60"))
RATE_LIMIT_QA_MAX = int(os.getenv("RATE_LIMIT_PROMPT_QA_MAX", "6"))
RATE_LIMIT_QA_WINDOW = int(os.getenv("RATE_LIMIT_PROMPT_QA_WINDOW", "300"))
# The website's anonymous score box: generous for a person, useless for a scraper.
RATE_LIMIT_PUBLIC_SCORE_MAX = int(os.getenv("RATE_LIMIT_PUBLIC_SCORE_MAX", "20"))
RATE_LIMIT_PUBLIC_SCORE_WINDOW = int(os.getenv("RATE_LIMIT_PUBLIC_SCORE_WINDOW", "3600"))
MAX_BODY_CHARS = 100_000
LIBRARY_PAGE = 500
PUBLIC_MAX_BODY_CHARS = 8_000
MAX_MODELS = 12
# What the public score box prices: one budget, one mid, one premium model.
PUBLIC_MODELS = ("gpt-5-mini", "claude-haiku-4-5", "claude-sonnet-4-6")
PUBLIC_DEFAULT_OUTPUT = 300
PUBLIC_DEFAULT_RUNS_PER_DAY = 20

Visibility = Literal["private", "org", "public"]


class ScoreRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=MAX_BODY_CHARS)
    variables: dict[str, VariableSpec] = Field(default_factory=dict)
    expected_output_tokens: Optional[int] = Field(default=None, ge=0, le=1_000_000)
    models: Optional[list[str]] = Field(default=None, max_length=MAX_MODELS)
    tools: list[str] = Field(default_factory=list, max_length=50)
    # When scoring a saved prompt's draft: reuse its cached AI check (if the text
    # still matches) and its "not applicable" marks, so the live badge and the
    # saved badge agree.
    prompt_id: Optional[str] = Field(default=None, max_length=64)
    dismissed: list[str] = Field(default_factory=list, max_length=100)


class FixRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=MAX_BODY_CHARS)
    variables: dict[str, VariableSpec] = Field(default_factory=dict)
    tools: list[str] = Field(default_factory=list, max_length=50)


class PromptWrite(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2_000)
    use_case: str = Field(default="", max_length=80)
    body: str = Field(..., min_length=1, max_length=MAX_BODY_CHARS)
    variables: dict[str, VariableSpec] = Field(default_factory=dict)
    tools: list[str] = Field(default_factory=list, max_length=50)
    expected_output_tokens: Optional[int] = Field(default=None, ge=0, le=1_000_000)
    runs_per_day: Optional[int] = Field(default=None, ge=0, le=10_000_000)
    model: Optional[str] = Field(default=None, max_length=80)
    dismissed: list[str] = Field(default_factory=list, max_length=100)


OUTSIDE_SHARING_OFF = "Sharing outside your company is off. An admin can turn it on on the Team page."


def _share_group(req: "PublishRequest", user: dict) -> Optional[str]:
    """The group_id to store: the chosen group when sharing with one, else None
    (sharing with the team or everyone takes a prompt out of its group). The
    group must be this company's; an admin may use any of them, anyone else
    only a group they're in."""
    if req.visibility != "group":
        return None
    if not req.group_id:
        raise HTTPException(status_code=400, detail="Pick a group.")
    with get_db() as conn:
        found = conn.execute("SELECT 1 FROM prompt_groups WHERE id = %s AND org_id = %s",
                             (req.group_id, _org(user))).fetchone()
        if not found:
            raise HTTPException(status_code=404, detail="Group not found")
        _, is_admin, groups = store._viewer_access(user.get("sub"), conn)
    if not is_admin and req.group_id not in groups:
        raise HTTPException(status_code=403, detail="You can only share with a group you're in.")
    return req.group_id


def _outside_sharing_allowed(visibility: str, user: dict) -> None:
    """Sharing with everyone needs the company's "share outside" switch (0020)."""
    if visibility == "public" and not store.community_on(_org(user)):
        raise HTTPException(status_code=403, detail=OUTSIDE_SHARING_OFF)


class PublishRequest(BaseModel):
    # Sharing goes to the team, to one group in it, or to everyone; "private"
    # isn't sharing (it would mark the prompt published, which shows it to the
    # whole team).
    visibility: Literal["org", "public", "group"] = "public"
    # Only with visibility "group": which of the company's groups (0023).
    group_id: Optional[str] = Field(default=None, max_length=80)
    # Accepted and ignored: sharing no longer asks authors to accept a risk
    # rating. Older clients still send it, so it must not become a 422.
    acknowledge_risk: bool = False


class DismissRequest(BaseModel):
    reason_id: str = Field(..., max_length=200)
    dismissed: bool = True


class CompareVariant(BaseModel):
    label: str = Field(default="", max_length=60)
    body: str = Field(..., min_length=1, max_length=MAX_BODY_CHARS)


class CompareRequest(BaseModel):
    variants: list[CompareVariant] = Field(..., min_length=2, max_length=3)
    model: Optional[str] = Field(default=None, max_length=80)


class AgentTryRequest(BaseModel):
    agent_id: str = Field(..., min_length=1, max_length=80)
    mode: Literal["instructions", "task"] = "task"
    task: Optional[str] = Field(default=None, max_length=4000)
    values: Optional[dict[str, str]] = None
    # The editor's unsaved text, so the estimate follows edits before a save.
    body: Optional[str] = Field(default=None, max_length=MAX_BODY_CHARS)


class PublicScoreRequest(BaseModel):
    body: str = Field(..., min_length=1, max_length=PUBLIC_MAX_BODY_CHARS)
    runs_per_day: int = Field(default=PUBLIC_DEFAULT_RUNS_PER_DAY, ge=1, le=1_000_000)


def _org(user: dict) -> Optional[str]:
    return user.get("org_id")


def _require_editor(user: dict) -> None:
    # Same RBAC as every other write in the product (viewer < editor < admin).
    from main import require_role
    require_role(user, "editor")


def _rate_limit(user: dict) -> None:
    if not shared_state.rate_limit_ok(f"prompt-score:{user.get('sub')}",
                                      RATE_LIMIT_SCORE_MAX, RATE_LIMIT_SCORE_WINDOW):
        raise HTTPException(status_code=429, detail="Too many attempts. Try again later.")


def _client_ip(request: Request) -> str:
    from main import client_ip
    return client_ip(request)


def _score(body: str, variables: dict[str, VariableSpec], tools: list[str],
           expected_output_tokens: Optional[int], org_id: Optional[str],
           measured: Optional[dict[str, int]] = None, probe: Optional[dict] = None,
           models: Optional[list[str]] = None, dismissed: Optional[list[str]] = None,
           ai: Optional[dict] = None, preferred: Optional[str] = None) -> tuple[dict, dict]:
    if models is None and preferred:
        # The author's own model is always in the table, first.
        models = list(dict.fromkeys([preferred] + default_models(load_defaults(org_id))))
    cost = score_cost(body, variables, expected_output_tokens=expected_output_tokens,
                      measured_output_tokens=measured, models=models, org_id=org_id)
    danger = score_danger(body, variables, tools=tools, probe=probe, dismissed=dismissed, ai=ai)
    return cost, danger


def _vars_dump(variables: dict[str, VariableSpec]) -> dict:
    return {k: v.model_dump(exclude_none=True) for k, v in variables.items()}


def _vars_load(raw) -> dict[str, VariableSpec]:
    return {k: VariableSpec(**v) for k, v in (raw or {}).items()}


def _owned(prompt_id: str, user: dict) -> dict:
    p = store.get_prompt(prompt_id, _org(user))
    if not p or not p["owned"]:
        raise HTTPException(status_code=404, detail="Prompt not found")
    return p


def _rescore_saved(p: dict, org_id: Optional[str], **overrides) -> tuple[dict, dict]:
    """Score a saved prompt with everything it knows: AI check, dismissals,
    latest QA measurements, the author's model."""
    measured, probe, _ = qa.latest_measurements(p["id"], org_id)
    body, tools = p["body"], p.get("tools") or []
    return _score(body, _vars_load(p.get("variables")), tools, p.get("expected_output_tokens"), org_id,
                  measured=overrides.get("measured", measured), probe=overrides.get("probe", probe),
                  models=overrides.get("models"), dismissed=p.get("dismissed") or [],
                  ai=ai_check.cached_only(p, body, tools), preferred=p.get("model"))


# ── scoring and fixing ───────────────────────────────────────────────────

@router.post("/score")
def score_prompt(req: ScoreRequest, user: dict = Depends(get_current_user)):
    """Cost per run (per model) and danger score for one prompt template."""
    _rate_limit(user)
    ai, preferred = None, None
    if req.prompt_id:
        p = store.get_prompt(req.prompt_id, _org(user))
        if p and p["owned"]:
            ai = ai_check.cached_only(p, req.body, req.tools)
            preferred = p.get("model")
    cost, danger = _score(req.body, req.variables, req.tools, req.expected_output_tokens,
                          _org(user), models=req.models, dismissed=req.dismissed, ai=ai, preferred=preferred)
    return {
        "variables": variables_in(req.body),
        "unknown_variables": sorted(set(req.variables) - set(variables_in(req.body))),
        "cost": cost,
        "danger": danger,
    }


@router.post("/fix")
def fix(req: FixRequest, user: dict = Depends(get_current_user)):
    """'Fix it for me': a deterministic hardening rewrite, plus the score after it."""
    _rate_limit(user)
    return fix_prompt(req.body, req.variables, req.tools)


@router.get("/qa-budget")
def qa_budget(user: dict = Depends(get_current_user)):
    """Free runs left this month on Arceo's key, and which of your own keys are set."""
    return qa.budget(_org(user))


# ── library CRUD ─────────────────────────────────────────────────────────

def _save_matches(req: "PromptWrite", pid: str, user: dict) -> list[dict]:
    """Plan §1 'Where matching shows up' 5: a save also answers with the top
    three prompts that do the same job or nearly so, for AI and MCP callers.
    A failed lookup never fails the save."""
    try:
        found = similarity.match_draft(
            {"body": req.body, "title": req.title or "", "description": req.description or "",
             "use_case": req.use_case or "",
             "variables": {k: (v.model_dump(exclude_none=True) if hasattr(v, "model_dump") else v)
                           for k, v in (req.variables or {}).items()}},
            _org(user), exclude_id=pid, k=3, mode="save")
    except Exception:  # noqa: BLE001 - matching is advisory
        return []
    return [m for m in found if m.get("level") in ("same", "close")][:3]


@router.get("")
def list_prompts(scope: Literal["all", "mine", "public"] = "all",
                 q: Optional[str] = Query(default=None, max_length=200),
                 use_case: Optional[str] = Query(default=None, max_length=80),
                 user: dict = Depends(get_current_user)):
    q = (q or "").strip() or None
    if q:
        # Same clean-up and ranking as the prompt matcher ("summarize email"
        # finds "Client email to 3 bullets"), with plain text hits merged in.
        ranked = similarity.search(q, _org(user), scope, limit=100)
        by_id = {r["id"]: r for r in store.list_prompts(_org(user), scope, None, use_case,
                                                         limit=len(ranked) or 1, ids=ranked)}
        rows = [by_id[i] for i in ranked if i in by_id]
    else:
        # The whole library fits on one page (about 250 seed prompts plus the org's own).
        rows = store.list_prompts(_org(user), scope, None, use_case, limit=LIBRARY_PAGE)
    for r in rows:
        r["owned"] = r.pop("org_id") == _org(user)
    return {"prompts": rows}


@router.post("")
def create_prompt(req: PromptWrite, user: dict = Depends(get_current_user)):
    _require_editor(user)
    _rate_limit(user)
    return save_new_prompt(req, user)


def save_new_prompt(req: PromptWrite, user: dict, with_matches: bool = True) -> dict:
    """Store a new draft (only its author sees it until it's shared) with its warnings and
    cost, the same way for the app's Save and an AI app's save_prompt (prompts/mcp_server).
    The caller has already checked the role and the rate limit."""
    ai = ai_check.run_ai_check(req.body, req.tools, _org(user))
    cost, danger = _score(req.body, req.variables, req.tools, req.expected_output_tokens, _org(user),
                          dismissed=req.dismissed, ai=ai, preferred=req.model)
    pid = store.new_id("pr")
    ts = store.now()
    with get_db() as conn:
        store.insert_prompt(conn, {
            "id": pid, "org_id": _org(user), "author_id": user.get("sub"),
            "author_name": store.display_name(conn, user),
            "title": req.title, "description": req.description, "use_case": req.use_case,
            "body": req.body, "variables": _vars_dump(req.variables), "tools": req.tools,
            "expected_output_tokens": req.expected_output_tokens, "runs_per_day": req.runs_per_day,
            "model": req.model, "dismissed": req.dismissed, "ai_check": ai,
            "cost_summary": cost, "danger_summary": danger,
            "created_at": ts, "updated_at": ts,
        })
    out = store.get_prompt(pid, _org(user))
    out["matches"] = _save_matches(req, pid, user) if with_matches else []
    return out


# ── starter packs: the old Arceo Library, copied in only on request ───────

STARTER_ORG = "arceo-library"   # seed.LIBRARY_ORG; unpublished 2026-12-14, so never in anyone's library
STARTER_ADD_MAX = 40


@router.get("/starters")
def list_starters(user: dict = Depends(get_current_user)):
    """The starter prompts a team can copy in, by kind of work. Titles, one line and
    a cost line only: the text is read when they're added."""
    from .team_router import _as_system
    with _as_system(), get_db() as conn:
        rows = conn.execute(
            "SELECT id, title, description, use_case, cost_summary, model FROM prompts WHERE org_id = %s "
            "ORDER BY use_case, title", (STARTER_ORG,)).fetchall()
    groups: dict[str, list] = {}
    for r in rows:
        h = store.hydrate(r)
        groups.setdefault(h.get("use_case") or "Other", []).append({
            "id": h["id"], "title": h["title"], "description": h.get("description"),
            "cost_summary": store.slim_cost_summary(h.get("cost_summary"), h.get("model")),
        })
    return {"groups": [{"use_case": k, "prompts": v} for k, v in groups.items()]}


class StarterAdd(BaseModel):
    ids: list[str] = Field(..., min_length=1, max_length=STARTER_ADD_MAX)


@router.post("/starters/add")
def add_starters(req: StarterAdd, user: dict = Depends(get_current_user)):
    """Copy starter prompts into the caller's company as their own drafts (they share
    them when they're ready). Picking the same one twice makes one copy."""
    _require_editor(user)
    from .team_router import _as_system
    with _as_system(), get_db() as conn:
        rows = conn.execute("SELECT * FROM prompts WHERE org_id = %s AND id = ANY(%s)",
                            (STARTER_ORG, list(dict.fromkeys(req.ids)))).fetchall()
    if not rows:
        raise HTTPException(status_code=404, detail="Those starter prompts aren't available.")
    ts, made = store.now(), []
    with get_db() as conn:
        name = store.display_name(conn, user)
        for src in rows:
            src = store.hydrate(src)
            pid = store.new_id("pr")
            store.insert_prompt(conn, {
                "id": pid, "org_id": _org(user), "author_id": user.get("sub"), "author_name": name,
                "title": src["title"], "description": src.get("description"), "use_case": src.get("use_case"),
                "body": src["body"], "variables": src.get("variables"), "tools": src.get("tools"),
                "expected_output_tokens": src.get("expected_output_tokens"), "model": src.get("model"),
                "cost_summary": src.get("cost_summary"), "danger_summary": src.get("danger_summary"),
                "created_at": ts, "updated_at": ts,
            })
            made.append(pid)
    similarity.invalidate()
    return {"ids": made}


@router.get("/{prompt_id}")
def get_prompt(prompt_id: str, user: dict = Depends(get_current_user)):
    p = store.get_prompt(prompt_id, _org(user))
    if not p:
        raise HTTPException(status_code=404, detail="Prompt not found")
    p["versions"] = store.list_versions(prompt_id, _org(user), p["owned"])
    return p


@router.put("/{prompt_id}")
def update_prompt(prompt_id: str, req: PromptWrite, user: dict = Depends(get_current_user)):
    _require_editor(user)
    _rate_limit(user)
    p = _owned(prompt_id, user)
    ai = ai_check.cached_or_run(p, req.body, req.tools, _org(user))
    text_changed = req.body != p["body"] or _vars_dump(req.variables) != (p.get("variables") or {})
    measured, probe, _ = (None, None, None) if text_changed else qa.latest_measurements(prompt_id, _org(user))
    cost, danger = _score(req.body, req.variables, req.tools, req.expected_output_tokens, _org(user),
                          measured=measured, probe=probe, dismissed=req.dismissed, ai=ai, preferred=req.model)
    fields = {
        "title": req.title, "description": req.description, "use_case": req.use_case,
        "body": req.body, "variables": _vars_dump(req.variables), "tools": req.tools,
        "expected_output_tokens": req.expected_output_tokens, "runs_per_day": req.runs_per_day,
        "model": req.model, "dismissed": req.dismissed, "ai_check": ai,
        "cost_summary": cost, "danger_summary": danger, "updated_at": store.now(),
    }
    if text_changed:
        # Edits to the text invalidate the last QA pass: it measured different words.
        fields["reliability"] = None
    with get_db() as conn:
        store.update_prompt(conn, prompt_id, _org(user), fields)
    out = store.get_prompt(prompt_id, _org(user))
    out["matches"] = _save_matches(req, prompt_id, user)
    return out


@router.delete("/{prompt_id}")
def delete_prompt(prompt_id: str, user: dict = Depends(get_current_user)):
    _require_editor(user)
    _owned(prompt_id, user)          # someone else's draft is invisible, so it can't be deleted either
    if not store.delete_prompt(prompt_id, _org(user)):
        raise HTTPException(status_code=404, detail="Prompt not found")
    return {"deleted": prompt_id}


@router.post("/{prompt_id}/dismiss")
def dismiss_reason(prompt_id: str, req: DismissRequest, user: dict = Depends(get_current_user)):
    """Mark one danger reason not applicable (or undo it). Only judgement calls
    can be dismissed; leaked secrets, personal data and attack results can't."""
    _require_editor(user)
    p = _owned(prompt_id, user)
    current = (p.get("danger_summary") or {}).get("reasons") or []
    match = next((r for r in current if r.get("id") == req.reason_id), None)
    if req.dismissed and (not match or not match.get("dismissable")):
        raise HTTPException(status_code=400, detail="That risk can't be marked as not applying.")
    dismissed = [d for d in (p.get("dismissed") or []) if d != req.reason_id]
    if req.dismissed:
        dismissed.append(req.reason_id)
    p["dismissed"] = dismissed
    cost, danger = _rescore_saved(p, _org(user))
    with get_db() as conn:
        store.update_prompt(conn, prompt_id, _org(user), {
            "dismissed": dismissed, "danger_summary": danger, "cost_summary": cost, "updated_at": store.now()})
    return store.get_prompt(prompt_id, _org(user))


@router.post("/{prompt_id}/publish")
def publish_prompt(prompt_id: str, req: PublishRequest, user: dict = Depends(get_current_user)):
    """Snapshot the draft as a new immutable version and share it.

    The warnings are recomputed on the exact text being published, so what a
    reader sees always describes that version and never a stale draft.

    The only thing that stops sharing is a password, key or someone's personal
    info in the text: that would leak with every copy. Risk ratings and test
    results don't gate sharing (readers see plain warnings instead), and
    `acknowledge_risk` is accepted but ignored. The latest test result is still
    recorded on the version as a measurement.
    """
    _require_editor(user)
    p = _owned(prompt_id, user)
    _outside_sharing_allowed(req.visibility, user)
    group_id = _share_group(req, user)
    _, _, reliability = qa.latest_measurements(prompt_id, _org(user))
    if p.get("reliability") is None:
        reliability = None  # the text changed since that test run
    cost, danger = _rescore_saved(p, _org(user))
    if danger["publish_blockers"]:
        raise HTTPException(status_code=409, detail=(
            "Publishing blocked: take the password, key or personal info out of the prompt first. "
            "Fix it for me does this."))
    version = int(p.get("published_version") or 0) + 1
    ts = store.now()
    with get_db() as conn:
        store.insert_version(conn, {
            "id": store.new_id("pv"), "org_id": _org(user), "prompt_id": prompt_id, "version": version,
            "title": p["title"], "body": p["body"], "variables": p.get("variables"),
            "tools": p.get("tools"), "expected_output_tokens": p.get("expected_output_tokens"),
            "cost": cost, "danger": danger, "reliability": reliability, "created_at": ts,
        })
        store.update_prompt(conn, prompt_id, _org(user), {
            "visibility": req.visibility, "group_id": group_id, "status": "published", "published_version": version,
            "cost_summary": cost, "danger_summary": danger, "updated_at": ts,
        })
    return store.get_prompt(prompt_id, _org(user))


# ── QA ───────────────────────────────────────────────────────────────────

@router.put("/{prompt_id}/tests")
def save_tests(prompt_id: str, suite: qa.QaSuite, user: dict = Depends(get_current_user)):
    _require_editor(user)
    _owned(prompt_id, user)
    with get_db() as conn:
        store.update_prompt(conn, prompt_id, _org(user), {"tests": suite.model_dump(), "updated_at": store.now()})
    return {"tests": suite.model_dump()}


def _qa_rate_limit(user: dict) -> None:
    if not shared_state.rate_limit_ok(f"prompt-qa:{_org(user)}", RATE_LIMIT_QA_MAX, RATE_LIMIT_QA_WINDOW):
        raise HTTPException(status_code=429, detail="Too many runs in a few minutes. Try again shortly.")


@router.post("/{prompt_id}/qa")
def run_prompt_qa(prompt_id: str, user: dict = Depends(get_current_user)):
    """Run the saved tests (or generate them) on real models plus canary attacks,
    then rescore: cost becomes MEASURED and danger includes the attack results."""
    _require_editor(user)
    _qa_rate_limit(user)
    p = _owned(prompt_id, user)
    suite = qa.QaSuite(**(p.get("tests") or {}))
    variables = _vars_load(p.get("variables"))
    static = score_danger(p["body"], variables, tools=p.get("tools") or [], dismissed=p.get("dismissed") or [],
                          ai=ai_check.cached_only(p, p["body"], p.get("tools") or []))
    try:
        result = qa.run_qa(p, suite, _org(user), static["untrusted_variables"])
    except qa.QaError as e:
        raise HTTPException(status_code=e.status, detail=str(e))
    preferred = [p["model"]] if p.get("model") else []
    models = list(dict.fromkeys(preferred + suite.models + default_models(load_defaults(_org(user)))))
    cost, danger = _rescore_saved(p, _org(user), measured=result["measured_output_tokens"],
                                  probe=result["probe"], models=models)
    fields = {"reliability": result["reliability"], "cost_summary": cost, "danger_summary": danger,
              "updated_at": store.now()}
    if result.get("generated_suite"):
        fields["tests"] = result["generated_suite"]  # reuse the generated tests next time
    with get_db() as conn:
        store.update_prompt(conn, prompt_id, _org(user), fields)
    return {**result, "cost": cost, "danger": danger}


@router.get("/{prompt_id}/qa")
def get_prompt_qa(prompt_id: str, user: dict = Depends(get_current_user)):
    _owned(prompt_id, user)
    return {"runs": qa.run_history(prompt_id, _org(user))}


@router.post("/{prompt_id}/compare")
def compare_versions(prompt_id: str, req: CompareRequest, user: dict = Depends(get_current_user)):
    """Private A/B: 2-3 versions of a prompt on the same inputs and model, side by
    side with measured cost and danger. Nothing is published; it costs one run."""
    _require_editor(user)
    _qa_rate_limit(user)
    p = _owned(prompt_id, user)
    org = _org(user)
    try:
        (model_key, provider), = qa.resolve_models([req.model or p.get("model") or qa.DEFAULT_QA_MODEL], org)
        keys = qa.Keys(org, {provider})
        suite = qa.QaSuite(**(p.get("tests") or {}))
        samples = qa._sample_values(p)
        cases = [c for c in suite.cases][:3] or [qa.QaCase(label="your sample", values=samples)]
        defaults = load_defaults(org)
        est = 0.0
        for v in req.variants:
            row = score_cost(v.body, {}, expected_output_tokens=qa.MAX_OUTPUT_TOKENS, models=[model_key],
                             org_id=org, allow_network=False)["models"][0]
            longest = max((sum(len(x) for x in c.values.values()) for c in cases), default=0)
            est += (row["usd_per_run"] + (price_call(model_key, longest // 3 + 200, 0, defaults=defaults)["usd"] or 0)) \
                * len(cases)
        qa.check_caps(est, keys, org)
        out, total = [], 0.0
        for v in req.variants:
            outputs, ins, outs = [], [], []
            for c in cases:
                r = qa.call_model(model_key, provider, None, qa._fill(v.body, {**samples, **c.values}), org,
                                  api_key=keys.key_for(provider))
                outputs.append(r["text"])
                ins.append(r["input_tokens"])
                outs.append(r["output_tokens"])
                total += price_call(model_key, r["input_tokens"], r["output_tokens"], defaults=defaults)["usd"] or 0.0
            usd = price_call(model_key, int(statistics.median(ins)), int(statistics.median(outs)), defaults=defaults)["usd"]
            danger = score_danger(v.body, _vars_load(p.get("variables")), tools=p.get("tools") or [])
            out.append({"label": v.label, "body": v.body, "outputs": outputs,
                        "cost": {"model_key": model_key, "usd_per_run": round(usd or 0.0, 8),
                                 "output_tokens": int(statistics.median(outs)), "basis": "measured"},
                        "danger": danger})
        keys.record("compare", total)
    except qa.QaError as e:
        raise HTTPException(status_code=e.status, detail=str(e))
    return {"model": model_key, "cases": [c.model_dump() for c in cases], "variants": out,
            "usd_total": round(total, 6), "runs_per_day": p.get("runs_per_day")}


def _try_inputs(prompt_id: str, req: AgentTryRequest, user: dict, conn) -> tuple[dict, dict]:
    from db import get_agent_from_db
    p = _owned(prompt_id, user)
    if req.body is not None:
        p = {**p, "body": req.body}
    agent = get_agent_from_db(conn, req.agent_id, org_id=_org(user))
    if not agent:
        raise HTTPException(status_code=404, detail="Agent not found")
    return p, agent


@router.post("/{prompt_id}/agent-try/estimate")
def agent_try_estimate(prompt_id: str, req: AgentTryRequest, user: dict = Depends(get_current_user)):
    """Free: what this prompt can reach inside one of your agents, and what it costs there."""
    _rate_limit(user)
    with get_db() as conn:
        p, agent = _try_inputs(prompt_id, req, user, conn)
        return agent_try.estimate(conn, p, agent, req.mode, req.task, req.values, _org(user))


@router.post("/{prompt_id}/agent-try/run")
async def agent_try_run(prompt_id: str, req: AgentTryRequest, user: dict = Depends(get_current_user)):
    """One real sandbox run of the agent with this prompt. Costs one run."""
    from main import _budget_gate, _run_heavy_job
    _require_editor(user)
    _qa_rate_limit(user)
    with get_db() as conn:
        p, agent = _try_inputs(prompt_id, req, user, conn)
    _budget_gate(agent["id"], _org(user))
    try:
        return await _run_heavy_job(agent_try.run, p, agent, req.mode, req.task, req.values, _org(user), user)
    except qa.QaError as e:
        raise HTTPException(status_code=e.status, detail=str(e))


@router.post("/{prompt_id}/use")
def use_prompt(prompt_id: str, user: dict = Depends(get_current_user)):
    """Count one use (filled in, then copied or opened in a chat app). The filled
    values never reach the server; only the count does. Each call is also one
    run in the run log (no fingerprint: there are no values to make one from)."""
    p = store.get_prompt(prompt_id, _org(user))
    if not p:
        raise HTTPException(status_code=404, detail="Prompt not found")
    if shared_state.should_fire_once(f"prompt-use:{prompt_id}:{user.get('sub')}", 600):
        store.increment_use(prompt_id)
    runs.log_run(_org(user), user.get("sub"), p, "web", via="web")
    return {"ok": True}


@router.post("/{prompt_id}/unpublish")
def unpublish_prompt(prompt_id: str, user: dict = Depends(get_current_user)):
    _require_editor(user)
    _owned(prompt_id, user)
    with get_db() as conn:
        store.update_prompt(conn, prompt_id, _org(user),
                            {"status": "draft", "visibility": "private", "group_id": None, "updated_at": store.now()})
    return store.get_prompt(prompt_id, _org(user))


@router.post("/{prompt_id}/fork")
def fork_prompt(prompt_id: str, user: dict = Depends(get_current_user)):
    """Copy a prompt you can read into your own org as a private draft."""
    _require_editor(user)
    src = store.get_prompt(prompt_id, _org(user))
    if not src:
        raise HTTPException(status_code=404, detail="Prompt not found")
    pid = store.new_id("pr")
    ts = store.now()
    with get_db() as conn:
        store.insert_prompt(conn, {
            "id": pid, "org_id": _org(user), "author_id": user.get("sub"),
            "author_name": store.display_name(conn, user),
            "title": f"{src['title']} (fork)", "description": src.get("description"),
            "use_case": src.get("use_case"), "body": src["body"], "variables": src.get("variables"),
            "tools": src.get("tools"), "expected_output_tokens": src.get("expected_output_tokens"),
            "model": src.get("model"), "parent_id": prompt_id, "cost_summary": src.get("cost_summary"),
            "danger_summary": src.get("danger_summary"), "created_at": ts, "updated_at": ts,
        })
    return store.get_prompt(pid, _org(user))


# ── public, unauthenticated ──────────────────────────────────────────────

@public_router.post("/prompts/score")
def public_score(req: PublicScoreRequest, request: Request):
    """The website's live box: paste a prompt, see its danger and monthly cost.

    Rules-only danger and the ~4 chars/token estimate (no outbound calls, so an
    anonymous visitor can't spend anything), IP rate-limited, nothing stored."""
    if not shared_state.rate_limit_ok(f"public-score:{_client_ip(request)}",
                                      RATE_LIMIT_PUBLIC_SCORE_MAX, RATE_LIMIT_PUBLIC_SCORE_WINDOW):
        raise HTTPException(status_code=429, detail="That's a lot of prompts. Sign up free to keep scoring.")
    cost = score_cost(req.body, {}, expected_output_tokens=PUBLIC_DEFAULT_OUTPUT, models=list(PUBLIC_MODELS),
                      allow_network=False)
    for m in cost["models"]:
        if m.get("available"):
            m["usd_per_month"] = round(m["usd_per_run"] * req.runs_per_day * 30, 2)
    danger = score_danger(req.body, {})
    return {"cost": cost, "danger": danger, "runs_per_day": req.runs_per_day,
            "assumed_output_tokens": PUBLIC_DEFAULT_OUTPUT}


@public_router.get("/prompts")
def public_list(q: Optional[str] = Query(default=None, max_length=200),
                use_case: Optional[str] = Query(default=None, max_length=80)):
    rows = store.list_prompts("", "public", q, use_case, limit=60)
    for r in rows:
        r.pop("org_id", None)
    return {"prompts": rows}


@public_router.get("/prompts/{prompt_id}")
def public_get(prompt_id: str):
    p = store.get_prompt(prompt_id, None)
    if not p:
        raise HTTPException(status_code=404, detail="Prompt not found")
    p.pop("org_id", None)
    p.pop("ai_check", None)
    return p


@public_router.post("/prompts/{prompt_id}/use")
def public_use(prompt_id: str, request: Request):
    if not store.get_prompt(prompt_id, None):
        raise HTTPException(status_code=404, detail="Prompt not found")
    if shared_state.should_fire_once(f"prompt-use:{prompt_id}:ip:{_client_ip(request)}", 600):
        store.increment_use(prompt_id)
    return {"ok": True}


@public_router.get("/creators/{author_id}")
def public_creator(author_id: str):
    return store.creator_profile(author_id)
