"""Who is calling the free scan: a GitHub Actions workflow, proven by GitHub.

The free GitHub Action has no Arceo API key. Instead the workflow asks GitHub
for a short-lived OpenID Connect (OIDC) token: a JWT signed by GitHub that says
which repository, owner and workflow run it came from. The action sends it in
the `X-GitHub-OIDC` header, and this module checks it:

  - the signature is GitHub's (keys fetched from GitHub's public JWKS),
  - it was issued by GitHub Actions (`iss`),
  - it was minted for THIS Arceo server (`aud` = our public URL), so a token
    meant for another service can't be replayed here,
  - it hasn't expired.

A separate header (not `Authorization: Bearer`) on purpose: the tenant and RBAC
middlewares in main.py read every bearer token as an Arceo sign-in, and a GitHub
token must never be mistaken for one.

GitHub's documentation for the token and its claims:
https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect
"""

from __future__ import annotations

import os

import jwt

ISSUER = "https://token.actions.githubusercontent.com"
JWKS_URL = f"{ISSUER}/.well-known/jwks"

# The audience the action asks GitHub for is the Arceo URL it calls (run.py),
# so each server accepts only tokens minted for it. Override per environment
# (e.g. http://localhost:8000 when testing the action against a laptop).
AUDIENCE = os.getenv("ARCEO_GITHUB_OIDC_AUDIENCE", "https://app.arceoai.app").rstrip("/")

# Claims the free-scan quota and logs depend on. A token without them is refused.
_REQUIRED = ["exp", "iat", "iss", "aud", "repository", "repository_owner", "repository_owner_id"]

# GitHub rotates its signing keys rarely; cache the key set for an hour, and
# give up on a slow fetch after 10s rather than holding the request open.
_jwks = jwt.PyJWKClient(JWKS_URL, cache_keys=True, lifespan=3600, timeout=10)


class OIDCError(Exception):
    """The token is missing, malformed, unsigned by GitHub, expired, or for someone else."""


def verify(token: str) -> dict:
    """Return the token's claims if GitHub signed it for this server, else raise OIDCError."""
    if not token or token.count(".") != 2:
        raise OIDCError("not a JWT")
    try:
        key = _jwks.get_signing_key_from_jwt(token).key
    except jwt.PyJWKClientError as e:
        # Unknown key id, or GitHub's key set couldn't be fetched.
        raise OIDCError(f"signing key: {e}") from e
    except jwt.InvalidTokenError as e:
        raise OIDCError(str(e)) from e
    try:
        return jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=AUDIENCE,
            issuer=ISSUER,
            options={"require": _REQUIRED},
            leeway=30,  # runner and server clocks can disagree by a few seconds
        )
    except jwt.InvalidTokenError as e:
        raise OIDCError(str(e)) from e
