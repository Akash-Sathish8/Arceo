"""The free GitHub Action's client side: run.py with no API key.

With no key, run.py asks GitHub for an OIDC token (audience = the Arceo URL)
and sends it as X-GitHub-OIDC. These tests fake both GitHub's token endpoint and
Arceo by replacing urllib.request.urlopen, and check what run.py sends and how
it reports each outcome. The server side is test_scan_free_github_action.py.
"""

from __future__ import annotations

import importlib.util
import json
import sys
import urllib.error
import urllib.parse
from pathlib import Path

import pytest

_RUN_PY = Path(__file__).resolve().parents[2] / ".github" / "actions" / "scan" / "run.py"
_TOKEN_URL = "https://pipelines.actions.example/idtoken/123?api-version=2.0"
_FILES = [{"path": "agent.py", "content": "from anthropic import Anthropic"}]
_OK = {"summary": {"verdict": "pass", "files_scanned": 1, "agents_found": 0}, "agents": []}


def _load(monkeypatch, tmp_path, *, key="", url=None, id_token=True, event=None):
    monkeypatch.setenv("ARCEO_API_KEY", key)
    if url is None:
        monkeypatch.delenv("ARCEO_API_URL", raising=False)
    else:
        monkeypatch.setenv("ARCEO_API_URL", url)
    if id_token:
        monkeypatch.setenv("ACTIONS_ID_TOKEN_REQUEST_URL", _TOKEN_URL)
        monkeypatch.setenv("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "runner-request-token")
    else:
        monkeypatch.delenv("ACTIONS_ID_TOKEN_REQUEST_URL", raising=False)
        monkeypatch.delenv("ACTIONS_ID_TOKEN_REQUEST_TOKEN", raising=False)
    event_path = tmp_path / "event.json"
    event_path.write_text(json.dumps(event or {}))
    monkeypatch.setenv("GITHUB_EVENT_PATH", str(event_path))
    summary = tmp_path / "summary.md"
    summary.write_text("")
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))

    spec = importlib.util.spec_from_file_location("arceo_scan_run_free", _RUN_PY)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["arceo_scan_run_free"] = mod
    spec.loader.exec_module(mod)
    return mod, summary


class _Resp:
    def __init__(self, status, body):
        self.status, self._body = status, json.dumps(body).encode()

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class _Body:
    def __init__(self, data):
        self._data = data

    def read(self):
        return self._data

    def close(self):
        pass


def _fake_net(monkeypatch, mod, *, scan_status=200, scan_body=_OK):
    """GitHub's token endpoint hands out "gh-oidc-token"; Arceo answers the scan."""
    seen = []

    def urlopen(req, timeout=None):
        headers = {k.lower(): v for k, v in req.header_items()}
        seen.append({"method": req.get_method(), "url": req.full_url, "headers": headers})
        if req.full_url.startswith(_TOKEN_URL.split("?")[0]):
            return _Resp(200, {"value": "gh-oidc-token"})
        if scan_status != 200:
            raise urllib.error.HTTPError(req.full_url, scan_status, "err", {},
                                         _Body(json.dumps(scan_body).encode()))
        return _Resp(200, scan_body)

    monkeypatch.setattr(mod.urllib.request, "urlopen", urlopen)
    return seen


def test_no_key_and_no_url_means_hosted_arceo(monkeypatch, tmp_path):
    mod, _ = _load(monkeypatch, tmp_path)
    assert mod.API_URL == "https://app.arceoai.app"


def test_free_scan_sends_githubs_token_minted_for_the_arceo_url(monkeypatch, tmp_path):
    mod, _ = _load(monkeypatch, tmp_path)
    seen = _fake_net(monkeypatch, mod)

    assert mod.call_scan(_FILES) == _OK

    token_req, scan_req = seen
    assert token_req["method"] == "GET"
    assert token_req["headers"]["authorization"] == "bearer runner-request-token"
    query = urllib.parse.parse_qs(urllib.parse.urlsplit(token_req["url"]).query)
    assert query["audience"] == ["https://app.arceoai.app"]
    assert query["api-version"] == ["2.0"], "GitHub's own query string must survive"

    assert scan_req["url"] == "https://app.arceoai.app/api/scan"
    assert scan_req["headers"]["x-github-oidc"] == "gh-oidc-token"
    assert "x-api-key" not in scan_req["headers"]


def test_with_a_key_no_github_token_is_requested(monkeypatch, tmp_path):
    mod, _ = _load(monkeypatch, tmp_path, key="ag_live", url="https://arceo.acme.internal")
    seen = _fake_net(monkeypatch, mod)
    mod.call_scan(_FILES)
    assert len(seen) == 1
    assert seen[0]["headers"]["x-api-key"] == "ag_live"
    assert "x-github-oidc" not in seen[0]["headers"]


def test_missing_id_token_permission_fails_and_names_the_fix(monkeypatch, tmp_path, capsys):
    mod, _ = _load(monkeypatch, tmp_path, id_token=False)
    _fake_net(monkeypatch, mod)
    with pytest.raises(SystemExit) as e:
        mod.call_scan(_FILES)
    assert e.value.code == 1
    err = capsys.readouterr().err
    assert "::error::" in err and "id-token: write" in err


def test_a_fork_pr_is_skipped_visibly_not_failed(monkeypatch, tmp_path, capsys):
    fork = {"pull_request": {"number": 7,
                             "head": {"repo": {"full_name": "stranger/agents"}},
                             "base": {"repo": {"full_name": "acme/agents"}}}}
    mod, summary = _load(monkeypatch, tmp_path, id_token=False, event=fork)
    assert mod.call_scan(_FILES) is None
    assert "::warning" in capsys.readouterr().err
    assert "did not run" in summary.read_text()


def test_the_daily_free_limit_is_a_visible_skip_not_a_broken_build(monkeypatch, tmp_path, capsys):
    mod, summary = _load(monkeypatch, tmp_path)
    _fake_net(monkeypatch, mod, scan_status=429,
              scan_body={"detail": "Free scan limit reached for acme (50 scans a day)."})
    assert mod.call_scan(_FILES) is None
    assert "Free scan limit reached for acme" in summary.read_text()
    assert "::warning" in capsys.readouterr().err


def test_a_refused_github_token_fails_with_the_servers_reason(monkeypatch, tmp_path, capsys):
    mod, _ = _load(monkeypatch, tmp_path)
    _fake_net(monkeypatch, mod, scan_status=401,
              scan_body={"detail": "GitHub identity token was not accepted."})
    with pytest.raises(SystemExit) as e:
        mod.call_scan(_FILES)
    assert e.value.code == 1
    assert "identity token was not accepted" in capsys.readouterr().err


def test_with_a_key_the_limit_is_still_an_error(monkeypatch, tmp_path):
    # Paying customers' 429s are not the free cap; they keep failing loudly.
    mod, _ = _load(monkeypatch, tmp_path, key="ag_live", url="https://arceo.acme.internal")
    _fake_net(monkeypatch, mod, scan_status=429, scan_body={"detail": "slow down"})
    with pytest.raises(SystemExit):
        mod.call_scan(_FILES)


def test_the_pr_comment_links_to_the_setup_page_not_a_domain_we_dont_own(monkeypatch, tmp_path):
    mod, _ = _load(monkeypatch, tmp_path)
    md = mod.render_markdown({"summary": {"verdict": "pass"}, "agents": [
        {"file": "a.py", "name": "bot", "blast_radius": {"score": 10}, "chains": []}]})
    assert "https://arceoai.app/github-action" in md
    assert "arceo.io" not in md
