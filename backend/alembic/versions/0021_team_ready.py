"""Team-ready: comparisons stay inside a company, and join links can be locked to a domain.

  battles, battle_entries, battle_votes
      public_read was `true` (0016): any company could read every comparison.
      Now a comparison is readable outside its company only when BOTH that
      company and the reader's company share outside themselves
      (organizations.community_sharing, 0020). Entries and votes follow their
      battle. org_isolation (own company) is unchanged.
  team_invites.email_domain
      Optional. When set, a join link only accepts emails at that domain.

Revision ID: 0021_team_ready
Revises: 0020_prompt_teams
Create Date: 2026-12-15
"""
from alembic import op
import sqlalchemy as sa

revision = "0021_team_ready"
down_revision = "0020_prompt_teams"
branch_labels = None
depends_on = None

# organizations is itself under RLS (a company sees only its own row), so the
# policy can't read another company's switch directly. This function reads it in
# the system context and returns only the boolean. A function-level
# "SET app.current_org" is refused on Neon (a non-superuser can't attach a
# custom setting to a function), so it switches with set_config(..., true) and
# switches straight back. An unset context already sees every row, so it's left
# alone; if the read fails the transaction aborts, so nothing leaks.
_FN = """
CREATE OR REPLACE FUNCTION arceo_org_shares_outside(oid text) RETURNS boolean
LANGUAGE plpgsql VOLATILE AS $fn$
DECLARE
  prev text := current_setting('app.current_org', true);
  on_ boolean;
BEGIN
  IF prev IS NOT NULL THEN
    PERFORM set_config('app.current_org', 'system', true);
  END IF;
  SELECT community_sharing INTO on_ FROM organizations WHERE id = oid;
  IF prev IS NOT NULL THEN
    PERFORM set_config('app.current_org', prev, true);
  END IF;
  RETURN COALESCE(on_, false);
END
$fn$
"""
_BATTLE_SHARED = (
    "arceo_org_shares_outside(battles.org_id) "
    "AND arceo_org_shares_outside(current_setting('app.current_org', true))"
)
_NEW = {
    "battles": _BATTLE_SHARED,
    # The battle subquery is itself under RLS: an entry or vote is readable exactly
    # when its battle is (own company, or both companies share outside).
    "battle_entries": "EXISTS (SELECT 1 FROM battles b WHERE b.id = battle_entries.battle_id)",
    "battle_votes": "EXISTS (SELECT 1 FROM battles b WHERE b.id = battle_votes.battle_id)",
}


def upgrade() -> None:
    op.execute(_FN)
    for t, pred in _NEW.items():
        op.execute(f"DROP POLICY IF EXISTS public_read ON {t}")
        op.execute(f"CREATE POLICY public_read ON {t} FOR SELECT USING ({pred})")
    op.add_column("team_invites", sa.Column("email_domain", sa.Text, nullable=True))


def downgrade() -> None:
    op.drop_column("team_invites", "email_domain")
    for t in _NEW:
        op.execute(f"DROP POLICY IF EXISTS public_read ON {t}")
        op.execute(f"CREATE POLICY public_read ON {t} FOR SELECT USING (true)")
    op.execute("DROP FUNCTION IF EXISTS arceo_org_shares_outside(text)")
