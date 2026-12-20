"""Prompts: a log of every run, for ranking (step 1 of the rating plan).

A "run" is one moment a library prompt reached an AI: an AI app pulled it
over MCP (use_prompt, a slash command, or a prompt sent from Arceo being
picked up), or someone copied or opened it from the web app. Ranking reads
these rows later: retries, switches and comebacks are worked out from one
person's runs over time (prompts/runs.py, behavior()).

  prompt_runs       one row per run. org_id is the company of the person who
                    ran it (a public prompt from another company still logs
                    under the runner's company). No prompt text, no filled-in
                    values and no AI output are stored: `fingerprint` is a
                    keyed one-way hash of the filled-in text, so two runs with
                    the same values match without the values being kept.
                    version is the prompt's published version at the time
                    (0 = never published). source: mcp_tool | mcp_command |
                    mcp_sent | web. via: oauth | key | web.
  prompt_searches   one row per find_prompts call: who, when, and the prompt
                    ids it showed, in order (JSON list). Not the search words.
                    A run within 10 minutes of a search that showed its prompt
                    gets that search's id and the prompt's position.

No foreign keys, like the other prompt tables (company deletion clears every
table with an org_id, see jobs/purge_demo_orgs.org_tables).

Revision ID: 0024_prompt_runs
Revises: 0023_prompt_groups
Create Date: 2026-12-19
"""
from alembic import op
import sqlalchemy as sa

revision = "0024_prompt_runs"
down_revision = "0023_prompt_groups"
branch_labels = None
depends_on = None

# The same tenant rule as every other org table (copied from 0023).
_ORG_PRED = ("current_setting('app.current_org', true) IS NULL "
             "OR current_setting('app.current_org', true) = 'system' "
             "OR org_id = current_setting('app.current_org', true)")

_TENANT_TABLES = ["prompt_runs", "prompt_searches"]


def upgrade() -> None:
    op.create_table(
        "prompt_runs",
        sa.Column("id", sa.Text, primary_key=True),
        sa.Column("org_id", sa.Text, nullable=False),
        sa.Column("user_id", sa.Text, nullable=False),
        sa.Column("prompt_id", sa.Text, nullable=False),
        sa.Column("version", sa.Integer, nullable=False, server_default="0"),
        sa.Column("source", sa.Text, nullable=False),
        sa.Column("app", sa.Text),
        sa.Column("via", sa.Text, nullable=False),
        sa.Column("fingerprint", sa.Text),
        sa.Column("search_id", sa.Text),
        sa.Column("search_rank", sa.Integer),
        sa.Column("created_at", sa.Text, nullable=False),
    )
    op.create_index("ix_prompt_runs_org_id", "prompt_runs", ["org_id"])
    # behavior() reads one person's runs in time order; scoring reads one prompt's.
    op.create_index("ix_prompt_runs_user_created", "prompt_runs", ["user_id", "created_at"])
    op.create_index("ix_prompt_runs_prompt_created", "prompt_runs", ["prompt_id", "created_at"])

    op.create_table(
        "prompt_searches",
        sa.Column("id", sa.Text, primary_key=True),
        sa.Column("org_id", sa.Text, nullable=False),
        sa.Column("user_id", sa.Text, nullable=False),
        sa.Column("result_ids", sa.Text, nullable=False),
        sa.Column("created_at", sa.Text, nullable=False),
    )
    op.create_index("ix_prompt_searches_org_id", "prompt_searches", ["org_id"])
    # log_run asks "this person's searches in the last 10 minutes" on every run.
    op.create_index("ix_prompt_searches_user_created", "prompt_searches", ["user_id", "created_at"])

    for t in _TENANT_TABLES:
        op.execute(f"ALTER TABLE {t} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {t} FORCE ROW LEVEL SECURITY")
        op.execute(f"CREATE POLICY org_isolation ON {t} USING ({_ORG_PRED}) WITH CHECK ({_ORG_PRED})")


def downgrade() -> None:
    for t in reversed(_TENANT_TABLES):
        op.execute(f"DROP POLICY IF EXISTS org_isolation ON {t}")
    op.drop_table("prompt_searches")
    op.drop_table("prompt_runs")
