"""The free GitHub Action: /api/scan with a GitHub OIDC token instead of an API key.

GitHub's real signing keys can't be used in a test, so `github_oidc._jwks` is
swapped for a fake key set holding one RSA key we generate here. Everything
after the key lookup (signature, issuer, audience, expiry, required claims,
quotas) runs for real. The Haiku extraction is stubbed, as in
test_honest_ci_gate.py, so the assertions target auth and quotas.
"""

from __future__ import annotations

import time
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

import github_oidc
import main

KID = "github-test-key"
_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class _FakeJWKS:
    """Stands in for GitHub's key set: knows exactly one key id."""

    def get_signing_key_from_jwt(self, token):
        kid = jwt.get_unverified_header(token).get("kid")
        if kid != KID:
            raise jwt.PyJWKClientError(f'Unable to find a signing key that matches: "{kid}"')
        return SimpleNamespace(key=_KEY.public_key())


def _token(*, key=_KEY, kid=KID, alg="RS256", drop=(), **overrides) -> str:
    now = int(time.time())
    claims = {
        "iss": github_oidc.ISSUER,
        "aud": github_oidc.AUDIENCE,
        "iat": now,
        "exp": now + 300,
        "repository": "acme/support-bot",
        "repository_owner": "acme",
        "repository_owner_id": "1001",
        **overrides,
    }
    for k in drop:
        claims.pop(k)
    return jwt.encode(claims, key, algorithm=alg, headers={"kid": kid})


_AGENT = {
    "name": "support-bot", "file": "agent.py",
    "blast_radius": {"score": 30, "coverage": {"totalActions": 2, "unclassifiedActions": 0}},
    "chains": [],
    "tools": [{"name": "zendesk", "actions": [
        {"name": "get_ticket", "risk_labels": ["touches_pii"], "reversible": True,
         "classification_source": "catalog"}]}],
}


@pytest.fixture()
def scan(client, monkeypatch):
    """POST /api/scan with the given headers and `n` files; the extractor is stubbed."""
    monkeypatch.setattr(github_oidc, "_jwks", _FakeJWKS())
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")  # pass the 503 guard
    monkeypatch.setattr(main, "_score_in_memory", lambda path, content, cli: dict(_AGENT, file=path))

    def run(headers: dict, n: int = 1):
        files = [{"path": f"agent{i}.py", "content": "from anthropic import Anthropic"} for i in range(n)]
        return client.post("/api/scan", headers=headers, json={"files": files, "threshold": 60})

    return run


def _oidc(token: str) -> dict:
    return {"X-GitHub-OIDC": token}


# ── The happy path ──────────────────────────────────────────────────────────

def test_a_github_signed_token_scans_without_an_api_key(scan):
    r = scan(_oidc(_token()))
    assert r.status_code == 200, r.text
    assert r.json()["summary"]["agents_found"] == 1


# ── Tokens that must be refused ─────────────────────────────────────────────

def test_no_credentials_at_all_says_how_to_fix_it(scan):
    r = scan({})
    assert r.status_code == 401
    assert "id-token: write" in r.json()["detail"]


@pytest.mark.parametrize("bad", [
    pytest.param(dict(aud="https://some-other-service.example"), id="minted-for-another-service"),
    pytest.param(dict(iss="https://evil.example"), id="not-issued-by-github-actions"),
    pytest.param(dict(exp=int(time.time()) - 120, iat=int(time.time()) - 600), id="expired"),
    pytest.param(dict(key=_OTHER_KEY), id="signed-by-someone-else-under-githubs-key-id"),
    pytest.param(dict(kid="unknown-key"), id="unknown-key-id"),
    pytest.param(dict(drop=("repository_owner_id",)), id="missing-owner-claim"),
])
def test_tokens_github_did_not_mint_for_us_are_refused(scan, bad):
    r = scan(_oidc(_token(**bad)))
    assert r.status_code == 401, r.text


def test_an_hmac_token_using_the_public_key_as_secret_is_refused(scan):
    # Algorithm confusion: sign HS256 with the PUBLIC key bytes, hoping the server
    # verifies with the same bytes as an HMAC secret. Only RS256 is accepted.
    pem = _KEY.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    forged = jwt.encode({"iss": github_oidc.ISSUER, "aud": github_oidc.AUDIENCE,
                         "iat": int(time.time()), "exp": int(time.time()) + 300,
                         "repository": "a/b", "repository_owner": "a", "repository_owner_id": "1"},
                        pem.decode()[:64], algorithm="HS256", headers={"kid": KID})
    assert scan(_oidc(forged)).status_code == 401


def test_garbage_in_the_header_is_refused(scan):
    assert scan(_oidc("not-a-jwt")).status_code == 401


def test_a_wrong_api_key_is_not_quietly_treated_as_a_free_scan(scan):
    r = scan({"X-API-Key": "ag_wrong", **_oidc(_token())})
    assert r.status_code == 401
    assert "X-API-Key" in r.json()["detail"]


# ── Quotas ──────────────────────────────────────────────────────────────────

def test_free_scans_read_at_most_25_files_and_an_oversize_request_costs_nothing(scan, monkeypatch):
    monkeypatch.setattr(main, "FREE_SCAN_OWNER_DAILY", 1)
    r = scan(_oidc(_token()), n=26)
    assert r.status_code == 400
    assert "25" in r.json()["detail"]
    # The refused request spent none of the owner's one scan for the day.
    assert scan(_oidc(_token()), n=25).status_code == 200


def test_each_github_account_has_a_daily_cap(scan, monkeypatch):
    monkeypatch.setattr(main, "FREE_SCAN_OWNER_DAILY", 2)
    assert scan(_oidc(_token())).status_code == 200
    assert scan(_oidc(_token())).status_code == 200
    r = scan(_oidc(_token()))
    assert r.status_code == 429
    assert "acme" in r.json()["detail"]
    # Another account is unaffected.
    other = _token(repository="globex/bot", repository_owner="globex", repository_owner_id="2002")
    assert scan(_oidc(other)).status_code == 200


def test_the_cap_follows_the_owner_id_not_the_repo(scan, monkeypatch):
    # New repos under the same account share one budget.
    monkeypatch.setattr(main, "FREE_SCAN_OWNER_DAILY", 1)
    assert scan(_oidc(_token(repository="acme/one"))).status_code == 200
    assert scan(_oidc(_token(repository="acme/two"))).status_code == 429


def test_a_global_cap_of_zero_switches_free_scans_off(scan, monkeypatch):
    monkeypatch.setattr(main, "FREE_SCAN_GLOBAL_DAILY", 0)
    r = scan(_oidc(_token()))
    assert r.status_code == 429


def test_api_key_scans_are_untouched_by_the_free_caps(scan, client, roles, monkeypatch):
    monkeypatch.setattr(main, "FREE_SCAN_GLOBAL_DAILY", 0)
    key = client.post("/api/keys", headers=roles["admin"]["headers"], json={"name": "ci"}).json()["key"]
    assert scan({"X-API-Key": key}, n=30).status_code == 200
