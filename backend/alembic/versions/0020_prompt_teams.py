"""Prompts: teams join by link, and each company decides on sharing outside it.

  organizations.community_sharing  off by default. Off = this company's prompts
                                   can't be shared with everyone, and other
                                   companies' public prompts don't show here.
  team_invites                     links an admin hands out (only their sha256 is
                                   kept). kind = join (a teammate joins with the
                                   role on the link; reusable up to max_uses until
                                   expires_at) | reset (one person sets a new
                                   password; one use). Tenant table, read by token
                                   before sign-in in the system context.

Revision ID: 0020_prompt_teams
Revises: 0019_prompt_oauth
Create Date: 2026-12-14
"""
from alembic import op
import sqlalchemy as sa

revision = "0020_prompt_teams"
down_revision = "0019_prompt_oauth"
branch_labels = None
depends_on = None

_ORG_PRED = ("current_setting('app.current_org', true) IS NULL "
             "OR current_setting('app.current_org', true) = 'system' "
             "OR org_id = current_setting('app.current_org', true)")


def upgrade() -> None:
    op.add_column("organizations", sa.Column("community_sharing", sa.Boolean, nullable=False,
                                             server_default=sa.false()))
    # A company that already shares outside itself chose that before the switch
    # existed: keep it on for them, so the Team page matches what's live.
    op.execute(
        "UPDATE organizations SET community_sharing = true WHERE id <> 'arceo-library' AND id IN ("
        " SELECT org_id FROM prompts WHERE visibility = 'public' AND status = 'published'"
        " UNION SELECT org_id FROM prompt_workflows WHERE visibility = 'public' AND status = 'published')")
    op.create_table(
        "team_invites",
        sa.Column("id", sa.Text, primary_key=True),
        sa.Column("org_id", sa.Text, nullable=False),
        sa.Column("token_hash", sa.Text, nullable=False),
        sa.Column("kind", sa.Text, nullable=False),                # join | reset
        sa.Column("role", sa.Text),                                # join links
        sa.Column("user_id", sa.Text),                             # reset links
        sa.Column("note", sa.Text),
        sa.Column("created_by", sa.Text, nullable=False),
        sa.Column("created_at", sa.Text, nullable=False),
        sa.Column("expires_at", sa.Text, nullable=False),
        sa.Column("max_uses", sa.Integer, nullable=False, server_default="1"),
        sa.Column("use_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("revoked_at", sa.Text),
        sa.UniqueConstraint("token_hash", name="uq_team_invites_token_hash"),
    )
    op.create_index("ix_team_invites_org_id", "team_invites", ["org_id"])
    op.execute("ALTER TABLE team_invites ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE team_invites FORCE ROW LEVEL SECURITY")
    op.execute(f"CREATE POLICY org_isolation ON team_invites USING ({_ORG_PRED}) WITH CHECK ({_ORG_PRED})")


def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS org_isolation ON team_invites")
    op.drop_table("team_invites")
    op.drop_column("organizations", "community_sharing")
