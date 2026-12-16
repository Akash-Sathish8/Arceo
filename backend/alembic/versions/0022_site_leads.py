"""Website contact form: keep every demo request and security question.

  site_leads  one row per message sent from arceoai.app/book-demo (topic demo |
              security). Before this the website only logged them, and Vercel
              keeps runtime logs for a short time, so a security report could
              be lost. Not a tenant table: only the system context reads or
              writes it (RLS on, system-only policy).

Revision ID: 0022_site_leads
Revises: 0021_team_ready
Create Date: 2026-12-15
"""
from alembic import op
import sqlalchemy as sa

revision = "0022_site_leads"
down_revision = "0021_team_ready"
branch_labels = None
depends_on = None

_SYSTEM = ("current_setting('app.current_org', true) IS NULL "
           "OR current_setting('app.current_org', true) = 'system'")


def upgrade() -> None:
    op.create_table(
        "site_leads",
        sa.Column("id", sa.Text, primary_key=True),
        sa.Column("created_at", sa.Text, nullable=False),
        sa.Column("topic", sa.Text, nullable=False),        # demo | security
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("email", sa.Text, nullable=False),
        sa.Column("company", sa.Text),
        sa.Column("role", sa.Text),
        sa.Column("message", sa.Text),
        sa.Column("emailed", sa.Boolean, nullable=False, server_default=sa.false()),
    )
    op.create_index("ix_site_leads_created_at", "site_leads", ["created_at"])
    op.execute("ALTER TABLE site_leads ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE site_leads FORCE ROW LEVEL SECURITY")
    op.execute(f"CREATE POLICY system_only ON site_leads USING ({_SYSTEM}) WITH CHECK ({_SYSTEM})")


def downgrade() -> None:
    op.drop_table("site_leads")
