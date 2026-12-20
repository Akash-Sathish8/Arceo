"""The run log (prompts/runs.py, migration 0024): step 1 of the rating plan.

Every way a library prompt reaches an AI logs exactly one run; no filled-in
text is stored; find_prompts links the runs that follow it; another company
can't read the rows; behavior() labels retries, switches and comebacks."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta
from urllib.parse import urlsplit, urlunsplit

import psycopg
import pytest

from db import DATABASE_URL, get_db
from prompts import runs
from prompts.runs import Signal, behavior
from tests.test_prompt_mcp import _person, _prompt, _result, _send, _tool

pytestmark = pytest.mark.usefixtures("community_everywhere")

VALUES = {"friend_name": "Aunt Petunia", "gift": "the hand-knitted scarf"}


def _runs(user_org: str, prompt_id: str) -> list[dict]:
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM prompt_runs WHERE org_id = %s AND prompt_id = %s ORDER BY created_at, id",
                            (user_org, prompt_id)).fetchall()
    return [dict(r) for r in rows]


def _user_id(who: dict) -> str:
    with get_db() as conn:
        return conn.execute("SELECT id FROM users WHERE email = %s", (who["email"],)).fetchone()["id"]


def _no_filled_text(row: dict) -> None:
    flat = json.dumps(row, default=str)
    for v in VALUES.values():
        assert v not in flat


# ── one run per way in ───────────────────────────────────────────────────

def test_use_prompt_logs_one_run_with_its_app_and_a_fingerprint(client):
    me = _person(client, "runs-tool")
    p = _prompt(client, me)
    text, err = _tool(client, me["key"], "use_prompt", {"id": p["id"], "values": VALUES})
    assert not err, text
    [row] = _runs(me["org_id"], p["id"])
    assert row["source"] == "mcp_tool"
    assert row["via"] == "key" and row["app"] == "test agent"   # a pasted key's label
    assert row["user_id"] == _user_id(me)
    assert row["version"] == 0                                 # never published
    assert row["fingerprint"] and len(row["fingerprint"]) == 32
    assert row["search_id"] is None and row["search_rank"] is None
    _no_filled_text(row)


def test_slash_command_logs_an_mcp_command_run(client):
    me = _person(client, "runs-cmd")
    p = _prompt(client, me)
    listed = _result(client, me["key"], "prompts/list")["prompts"]
    name = next(x["name"] for x in listed if x["title"] == p["title"])
    _result(client, me["key"], "prompts/get", {"name": name, "arguments": VALUES})
    [row] = _runs(me["org_id"], p["id"])
    assert row["source"] == "mcp_command" and row["fingerprint"]
    _no_filled_text(row)


def test_a_sent_prompt_logs_its_run_when_the_ai_picks_it_up_not_when_sent(client):
    me = _person(client, "runs-sent")
    p = _prompt(client, me)
    _send(client, me, p["id"], VALUES)
    assert _runs(me["org_id"], p["id"]) == []                  # sent from the web app: no run yet
    text, err = _tool(client, me["key"], "use_prompt", {})
    assert not err and "Aunt Petunia" in text
    [row] = _runs(me["org_id"], p["id"])
    assert row["source"] == "mcp_sent" and row["fingerprint"]
    _no_filled_text(row)


def test_a_web_copy_logs_a_web_run_without_a_fingerprint(client):
    me = _person(client, "runs-web")
    p = _prompt(client, me)
    r = client.post(f"/api/prompts/{p['id']}/use", headers=me["headers"])
    assert r.status_code == 200, r.text
    [row] = _runs(me["org_id"], p["id"])
    assert (row["source"], row["via"], row["app"], row["fingerprint"]) == ("web", "web", None, None)


def test_each_use_is_its_own_run_even_when_the_use_count_holds_still(client):
    me = _person(client, "runs-many")
    p = _prompt(client, me)
    for _ in range(3):
        _tool(client, me["key"], "use_prompt", {"id": p["id"], "values": VALUES})
    assert len(_runs(me["org_id"], p["id"])) == 3              # retries are the point; no 10-minute dedupe


def test_published_version_is_recorded(client):
    me = _person(client, "runs-ver")
    p = _prompt(client, me)
    r = client.post(f"/api/prompts/{p['id']}/publish", headers=me["headers"], json={"visibility": "org"})
    assert r.status_code == 200, r.text
    _tool(client, me["key"], "use_prompt", {"id": p["id"], "values": VALUES})
    [row] = _runs(me["org_id"], p["id"])
    assert row["version"] == 1


def test_a_public_prompt_from_another_company_logs_under_the_runners_company(client):
    author, runner = _person(client, "runs-author"), _person(client, "runs-runner")
    p = _prompt(client, author)
    assert client.post(f"/api/prompts/{p['id']}/publish", headers=author["headers"],
                       json={"visibility": "public"}).status_code == 200
    text, err = _tool(client, runner["key"], "use_prompt", {"id": p["id"], "values": VALUES})
    assert not err, text
    assert len(_runs(runner["org_id"], p["id"])) == 1
    assert _runs(author["org_id"], p["id"]) == []


# ── fingerprints ─────────────────────────────────────────────────────────

def test_same_values_same_fingerprint_different_values_different(client):
    me = _person(client, "runs-fp")
    p = _prompt(client, me)
    for values in (VALUES, VALUES, {**VALUES, "gift": "the teapot"}):
        _tool(client, me["key"], "use_prompt", {"id": p["id"], "values": values})
    a, b, c = (r["fingerprint"] for r in _runs(me["org_id"], p["id"]))
    assert a == b != c


def test_fingerprint_is_keyed_not_a_plain_hash(monkeypatch):
    import hashlib
    import auth
    text = "Write a thank-you note to Bob."
    assert runs.fingerprint(text) != hashlib.sha256(text.encode()).hexdigest()[:32]
    first = runs.fingerprint(text)
    monkeypatch.setattr(auth, "SECRET_KEY", "a-different-secret")
    assert runs.fingerprint(text) != first
    assert runs.fingerprint(None) is None


# ── searches ─────────────────────────────────────────────────────────────

def test_a_run_after_find_prompts_carries_the_search_and_position(client):
    me = _person(client, "runs-search")
    p1 = _prompt(client, me, title=f"Thank-you note alpha {uuid.uuid4().hex[:6]}")
    p2 = _prompt(client, me, title=f"Thank-you note beta {uuid.uuid4().hex[:6]}")
    text, err = _tool(client, me["key"], "find_prompts", {"what": "all"})
    assert not err, text
    with get_db() as conn:
        [search] = conn.execute("SELECT * FROM prompt_searches WHERE org_id = %s", (me["org_id"],)).fetchall()
    shown = json.loads(search["result_ids"])
    assert set(shown) >= {p1["id"], p2["id"]}
    assert "thank" not in json.dumps(dict(search), default=str).lower()   # ids only, no search words or titles
    _tool(client, me["key"], "use_prompt", {"id": p2["id"], "values": VALUES})
    [row] = _runs(me["org_id"], p2["id"])
    assert row["search_id"] == search["id"]
    assert row["search_rank"] == shown.index(p2["id"]) + 1


def test_a_run_long_after_the_search_is_not_linked(client):
    me = _person(client, "runs-stale")
    p = _prompt(client, me)
    _tool(client, me["key"], "find_prompts", {"what": "all"})
    with get_db() as conn:
        conn.execute("UPDATE prompt_searches SET created_at = %s WHERE org_id = %s",
                     ((datetime.utcnow() - timedelta(minutes=11)).isoformat(), me["org_id"]))
    _tool(client, me["key"], "use_prompt", {"id": p["id"], "values": VALUES})
    [row] = _runs(me["org_id"], p["id"])
    assert row["search_id"] is None


# ── safety ───────────────────────────────────────────────────────────────

def test_a_broken_run_log_never_fails_the_tool_call(client, monkeypatch):
    me = _person(client, "runs-broken")
    p = _prompt(client, me)

    def boom(*a, **k):
        raise RuntimeError("database is down")
    monkeypatch.setattr(runs, "get_db", boom)
    text, err = _tool(client, me["key"], "use_prompt", {"id": p["id"], "values": VALUES})
    assert not err and "Aunt Petunia" in text
    text, err = _tool(client, me["key"], "find_prompts", {"what": "thank-you"})
    assert not err, text
    assert client.post(f"/api/prompts/{p['id']}/use", headers=me["headers"]).status_code == 200


def test_unknown_source_is_a_programming_error():
    with pytest.raises(ValueError):
        runs.log_run("org", "user", {"id": "p"}, "carrier_pigeon", via="web")


def test_tables_have_forced_org_rls():
    with get_db() as conn:
        rows = conn.execute("SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class "
                            "WHERE relname IN ('prompt_runs', 'prompt_searches')").fetchall()
        assert {r["relname"]: (r["relrowsecurity"], r["relforcerowsecurity"]) for r in rows} == {
            "prompt_runs": (True, True), "prompt_searches": (True, True)}


_ROLE, _PW = "arceo_runs_test_app", "runs_pw"


@pytest.fixture()
def app_role():
    with psycopg.connect(DATABASE_URL, autocommit=True) as admin:
        admin.execute(f"DROP ROLE IF EXISTS {_ROLE}")
        admin.execute(f"CREATE ROLE {_ROLE} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '{_PW}'")
        admin.execute(f"GRANT SELECT ON prompt_runs, prompt_searches TO {_ROLE}")
    yield
    with psycopg.connect(DATABASE_URL, autocommit=True) as admin:
        admin.execute(f"DROP OWNED BY {_ROLE}")
        admin.execute(f"DROP ROLE IF EXISTS {_ROLE}")


def test_another_company_cannot_read_your_runs_or_searches(client, app_role):
    me, other = _person(client, "runs-mine"), _person(client, "runs-other")
    p = _prompt(client, me)
    _tool(client, me["key"], "find_prompts", {"what": "all"})
    _tool(client, me["key"], "use_prompt", {"id": p["id"], "values": VALUES})
    u = urlsplit(DATABASE_URL)
    url = urlunsplit((u.scheme, f"{_ROLE}:{_PW}@{u.hostname}:{u.port or 5432}", u.path, "", ""))
    with psycopg.connect(url) as conn:
        for org, expected in ((other["org_id"], 0), (me["org_id"], 1)):
            conn.execute("SELECT set_config('app.current_org', %s, false)", (org,))
            n_runs = conn.execute("SELECT COUNT(*) FROM prompt_runs WHERE prompt_id = %s", (p["id"],)).fetchone()[0]
            n_search = conn.execute("SELECT COUNT(*) FROM prompt_searches WHERE user_id = %s",
                                    (_user_id(me),)).fetchone()[0]
            assert (n_runs, n_search) == (expected, expected), org


# ── behavior(): the pure signal rules ────────────────────────────────────

T0 = datetime(2026, 12, 19, 10, 0)


def _r(id_, prompt, minutes, fp="v1", search=None) -> dict:
    return {"id": id_, "prompt_id": prompt, "fingerprint": fp, "search_id": search,
            "created_at": (T0 + timedelta(minutes=minutes)).isoformat()}


def test_the_worked_example():
    timeline = [
        _r("r1", "faq", 2, "A"),
        _r("r2", "faq", 5, "A", search="s1"),            # same prompt, same values, 3 min later
        _r("r3", "policy", 7, "C", search="s1"),         # a different prompt from the same search
        _r("r4", "policy", 60 * 24, "B"),                # next day, new values
    ]
    assert behavior(timeline) == [Signal("r1", "retry", False), Signal("r2", "switch", False),
                                  Signal("r3", "comeback", True)]


def test_different_values_soon_after_is_working_through_a_list_not_a_retry():
    assert behavior([_r("r1", "faq", 0, "A"), _r("r2", "faq", 2, "B"), _r("r3", "faq", 4, "C")]) == []


def test_same_values_after_the_window_is_not_a_retry():
    assert behavior([_r("r1", "faq", 0, "A"), _r("r2", "faq", 11, "A")]) == []


def test_web_runs_have_no_fingerprint_so_never_count_as_retries():
    assert behavior([_r("r1", "faq", 0, None), _r("r2", "faq", 1, None)]) == []


def test_a_switch_needs_the_same_search_and_the_very_next_run():
    no_search = [_r("r1", "faq", 0, "A"), _r("r2", "policy", 1, "B")]
    other_search = [_r("r1", "faq", 0, "A", "s1"), _r("r2", "policy", 1, "B", "s2")]
    too_late = [_r("r1", "faq", 0, "A", "s1"), _r("r2", "policy", 11, "B", "s1")]
    assert behavior(no_search) == behavior(other_search) == behavior(too_late) == []


def test_the_exact_same_values_the_next_day_is_not_a_comeback():
    assert behavior([_r("r1", "faq", 0, "A"), _r("r2", "faq", 60 * 24, "A")]) == []


def test_a_web_copy_the_next_day_is_a_comeback():
    assert behavior([_r("r1", "faq", 0, None), _r("r2", "faq", 60 * 24, None)]) == [Signal("r1", "comeback", True)]


def test_a_retry_wins_over_a_switch_and_runs_with_no_follow_up_get_nothing():
    # faq -> policy -> faq again with the same values, all from one search:
    # r1 is both retried and switched away from (retry wins, one signal per run),
    # r2 was dropped for faq (a switch), r3 has no follow-up.
    timeline = [_r("r1", "faq", 0, "A", "s1"), _r("r2", "policy", 1, "B", "s1"), _r("r3", "faq", 2, "A", "s1")]
    assert behavior(timeline) == [Signal("r1", "retry", False), Signal("r2", "switch", False)]


def test_order_of_input_does_not_matter():
    timeline = [_r("r1", "faq", 2, "A"), _r("r2", "faq", 5, "A")]
    assert behavior(reversed(timeline)) == behavior(timeline) == [Signal("r1", "retry", False)]


def test_runs_for_user_reads_one_persons_runs_oldest_first(client):
    me = _person(client, "runs-read")
    p = _prompt(client, me)
    for values in (VALUES, VALUES):
        _tool(client, me["key"], "use_prompt", {"id": p["id"], "values": values})
    rows = runs.runs_for_user(me["org_id"], _user_id(me))
    assert [r["prompt_id"] for r in rows] == [p["id"], p["id"]]
    assert [s.kind for s in behavior(rows)] == ["retry"]
