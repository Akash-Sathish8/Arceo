"""Prompts: groups inside a company.

A company admin makes groups (Sales, Support, Legal...) and puts people in
them. A prompt shared with a group is seen by that group's members, its author
and the company's admins, and by nobody else in the company. The rule itself
lives in the app (next to store.draft_rule); this migration only adds the data.

  prompt_groups          one row per group. The name is unique within a
                         company, ignoring case and spaces at either end.
  prompt_group_members   who is in which group: one row per person per group.
                         org_id is repeated here so RLS can scope it like
                         every other tenant table.
  prompts.group_id       the group a prompt is shared with when its visibility
                         is 'group'; NULL otherwise. (visibility is plain text,
                         private|org|public today, so 'group' needs no change
                         here.)

No foreign keys, like the other prompt tables. Deleting a company clears its
tables in alphabetical order (jobs/purge_demo_orgs.org_tables), which a key
from prompts to prompt_groups would break. A group_id left pointing at a
deleted group fails closed: that group has no members, so only the author and
admins can see the prompt. The delete-group endpoint should still turn its
prompts back into drafts and remove its members.

Revision ID: 0023_prompt_groups
Revises: 0022_site_leads
Create Date: 2026-12-15
"""
from alembic import op
import sqlalchemy as sa

revision = "0023_prompt_groups"
down_revision = "0022_site_leads"
branch_labels = None
depends_on = None

# The same tenant rule as every other org table (copied from 0020).
_ORG_PRED = ("current_setting('app.current_org', true) IS NULL "
             "OR current_setting('app.current_org', true) = 'system' "
             "OR org_id = current_setting('app.current_org', true)")

_TENANT_TABLES = ["prompt_groups", "prompt_group_members"]


def upgrade() -> None:
    op.create_table(
        "prompt_groups",
        sa.Column("id", sa.Text, primary_key=True),
        sa.Column("org_id", sa.Text, nullable=False),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("created_by", sa.Text, nullable=False),
        sa.Column("created_at", sa.Text, nullable=False),
        sa.Column("updated_at", sa.Text),
    )
    op.create_index("ix_prompt_groups_org_id", "prompt_groups", ["org_id"])
    # "Sales" and " sales " are the same group within one company.
    op.execute("CREATE UNIQUE INDEX uq_prompt_groups_org_name "
               "ON prompt_groups (org_id, lower(btrim(name)))")

    op.create_table(
        "prompt_group_members",
        sa.Column("group_id", sa.Text, nullable=False),
        sa.Column("user_id", sa.Text, nullable=False),
        sa.Column("org_id", sa.Text, nullable=False),
        sa.Column("added_by", sa.Text),
        sa.Column("added_at", sa.Text, nullable=False),
        # One row per person per group: adding someone twice is a no-op, not a duplicate.
        sa.PrimaryKeyConstraint("group_id", "user_id", name="pk_prompt_group_members"),
    )
    op.create_index("ix_prompt_group_members_org_id", "prompt_group_members", ["org_id"])
    # The visibility check asks "which groups is this person in?" on every read.
    op.create_index("ix_prompt_group_members_user_id", "prompt_group_members", ["user_id"])

    op.add_column("prompts", sa.Column("group_id", sa.Text, nullable=True))
    op.create_index("ix_prompts_group_id", "prompts", ["group_id"])

    for t in _TENANT_TABLES:
        op.execute(f"ALTER TABLE {t} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {t} FORCE ROW LEVEL SECURITY")
        op.execute(f"CREATE POLICY org_isolation ON {t} USING ({_ORG_PRED}) WITH CHECK ({_ORG_PRED})")


def downgrade() -> None:
    for t in reversed(_TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS org_isolation ON {t}")
    op.drop_index("ix_prompts_group_id", table_name="prompts")
    op.drop_column("prompts", "group_id")
    op.drop_table("prompt_group_members")
    op.drop_table("prompt_groups")
