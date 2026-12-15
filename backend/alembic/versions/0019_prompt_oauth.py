"""Prompts: "Sign in with Arceo" for AI apps (Claude, ChatGPT, Copilot...) on /mcp.

  prompt_oauth_clients      apps that registered themselves (OAuth dynamic client
                            registration). Not a tenant table: an app like
                            Claude registers once, before anyone signs in. A
                            confidential client's secret is checked as plain
                            text by the SDK, so it is stored like any other
                            secret: `client_secret` with an `_enc` twin
                            (encryption.ENCRYPTED_COLUMNS).
  prompt_oauth_requests     an app's "let me in" waiting on the person's Allow
                            (10 minutes, used once). Pre-login, so no org.
  prompt_oauth_connections  one per person per app they allowed: what the
                            Connected apps list shows and Disconnect turns off
                            (revoked_at). Tenant table.
  prompt_oauth_grants       the codes and tokens issued for a connection, only
                            their sha256 (token_hash, unique). kind = code |
                            access | refresh. used_at on a code or refresh token
                            = spent; spending one twice revokes the connection.
                            Tenant table.

Tenant tables use the same `org_isolation` policy as 0018.

Revision ID: 0019_prompt_oauth
Revises: 0018_prompt_agent
Create Date: 2026-12-15
"""
from alembic import op
import sqlalchemy as sa

revision = "0019_prompt_oauth"
down_revision = "0018_prompt_agent"
branch_labels = None
depends_on = None

_ORG_PRED = ("current_setting('app.current_org', true) IS NULL "
             "OR current_setting('app.current_org', true) = 'system' "
             "OR org_id = current_setting('app.current_org', true)")

_TENANT_TABLES = ["prompt_oauth_connections", "prompt_oauth_grants"]


def upgrade() -> None:
    op.create_table(
        "prompt_oauth_clients",
        sa.Column("id", sa.Text, primary_key=True),                 # the client_id
        sa.Column("client_name", sa.Text),
        sa.Column("info", sa.Text, nullable=False),                 # registration metadata, JSON, no secret
        sa.Column("client_secret", sa.Text),
        sa.Column("client_secret_enc", sa.LargeBinary),
        sa.Column("created_at", sa.Text, nullable=False),
    )

    op.create_table(
        "prompt_oauth_requests",
        sa.Column("id", sa.Text, primary_key=True),
        sa.Column("client_id", sa.Text, nullable=False),
        sa.Column("params", sa.Text, nullable=False),               # state, scopes, PKCE challenge, redirect, resource
        sa.Column("created_at", sa.Text, nullable=False),
        sa.Column("expires_at", sa.Text, nullable=False),
        sa.Column("used_at", sa.Text),
    )

    op.create_table(
        "prompt_oauth_connections",
        sa.Column("id", sa.Text, primary_key=True),
        sa.Column("org_id", sa.Text, nullable=False, server_default="default"),
        sa.Column("user_id", sa.Text, nullable=False),
        sa.Column("client_id", sa.Text, nullable=False),
        sa.Column("client_name", sa.Text),
        sa.Column("created_at", sa.Text, nullable=False),
        sa.Column("last_used_at", sa.Text),
        sa.Column("revoked_at", sa.Text),
    )
    op.create_index("ix_prompt_oauth_connections_org_id", "prompt_oauth_connections", ["org_id"])
    op.create_index("ix_prompt_oauth_connections_user_client", "prompt_oauth_connections", ["user_id", "client_id"])

    op.create_table(
        "prompt_oauth_grants",
        sa.Column("id", sa.Text, primary_key=True),
        sa.Column("org_id", sa.Text, nullable=False, server_default="default"),
        sa.Column("connection_id", sa.Text, nullable=False),
        sa.Column("kind", sa.Text, nullable=False),                 # code | access | refresh
        sa.Column("token_hash", sa.Text, nullable=False),
        sa.Column("params", sa.Text),                               # a code's PKCE challenge + redirect, JSON
        sa.Column("created_at", sa.Text, nullable=False),
        sa.Column("expires_at", sa.Text, nullable=False),
        sa.Column("used_at", sa.Text),
        sa.UniqueConstraint("token_hash", name="uq_prompt_oauth_grants_token_hash"),
    )
    op.create_index("ix_prompt_oauth_grants_org_id", "prompt_oauth_grants", ["org_id"])
    op.create_index("ix_prompt_oauth_grants_connection_id", "prompt_oauth_grants", ["connection_id"])

    for t in _TENANT_TABLES:
        op.execute(f"ALTER TABLE {t} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {t} FORCE ROW LEVEL SECURITY")
        op.execute(f"CREATE POLICY org_isolation ON {t} USING ({_ORG_PRED}) WITH CHECK ({_ORG_PRED})")


def downgrade() -> None:
    for t in reversed(_TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS org_isolation ON {t}")
    op.drop_table("prompt_oauth_grants")
    op.drop_table("prompt_oauth_connections")
    op.drop_table("prompt_oauth_requests")
    op.drop_table("prompt_oauth_clients")
