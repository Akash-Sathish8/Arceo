"""Delete open-demo tenants older than the retention window.

Open-demo logins (ARCEO_OPEN_DEMO_LOGIN) create a fresh org per login. Their
users carry the marker `+demo-<8 hex>@` in the stored email (main.py
_provision_open_demo_tenant), and that exact shape is what this job keys on:
an org is purged when every one of its users has it and the org is older than
DEMO_ORG_RETENTION_DAYS (default 7). Real sign-ups can't use the marker
(signup refuses it), and a real account never falls into a demo tenant (login
checks for one first). The seeded admin org and every real signup are untouched.

Everything the org owns goes: every table with an org_id column (agents and
Prompts tables alike), except audit_log, which is append-only by trigger and
stays as the record that the org existed.

    python -m jobs.purge_demo_orgs            # canonical entrypoint
    GET /api/internal/cron/purge-demo-orgs    # the Vercel cron wrapper
"""

import os
from datetime import datetime, timedelta

from db import get_db

# Deleted first, in this order (foreign keys between them). Every other table
# with an org_id follows, then agents (cascades to agent_tools/tool_actions),
# users and the org itself.
_FIRST = (
    "pending_requests", "execution_log", "simulations", "sweeps", "policies",
    "regression_baselines", "cost_overrides", "agent_budgets", "forecast_snapshots",
    "api_keys", "test_data", "workspace_settings",
)
_LAST = ("agents", "users")
_KEEP = {"audit_log"}

# The stored-email shape of an open-demo user: local+demo-<8 hex>@domain.
DEMO_EMAIL_RE = r"\+demo-[0-9a-f]{8}@"


def purge_demo_orgs(now: datetime | None = None) -> dict:
    days = int(os.getenv("DEMO_ORG_RETENTION_DAYS", "7"))
    cutoff = ((now or datetime.utcnow()) - timedelta(days=days)).isoformat()
    purged, failed = [], []
    with get_db() as conn:
        rows = conn.execute(
            "SELECT o.id FROM organizations o "
            "WHERE o.created_at < %s "
            "AND EXISTS (SELECT 1 FROM users u WHERE u.org_id = o.id) "
            "AND NOT EXISTS (SELECT 1 FROM users u WHERE u.org_id = o.id AND u.email !~ %s)",
            (cutoff, DEMO_EMAIL_RE),
        ).fetchall()
        order = org_tables(conn)
        for r in rows:
            org_id = r["id"]
            # One org failing (a table nobody listed, a new FK) must not undo the rest.
            conn.execute("SAVEPOINT purge_org")
            try:
                for table in order:
                    conn.execute(f"DELETE FROM {table} WHERE org_id = %s", (org_id,))
                conn.execute("DELETE FROM organizations WHERE id = %s", (org_id,))
                conn.execute("RELEASE SAVEPOINT purge_org")
                purged.append(org_id)
            except Exception:
                conn.execute("ROLLBACK TO SAVEPOINT purge_org")
                failed.append(org_id)
    return {"purged": len(purged), "failed": len(failed), "retention_days": days}


def org_tables(conn) -> list[str]:
    """Every table an org's rows live in, in a safe delete order (audit_log excluded)."""
    scoped = {r["table_name"] for r in conn.execute(
        "SELECT c.table_name FROM information_schema.columns c "
        "JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema "
        "WHERE c.column_name = 'org_id' AND c.table_schema = current_schema() "
        "AND t.table_type = 'BASE TABLE'").fetchall()}
    middle = sorted(scoped - set(_FIRST) - set(_LAST) - _KEEP)
    return [t for t in _FIRST if t in scoped] + middle + [t for t in _LAST if t in scoped]


if __name__ == "__main__":
    print(purge_demo_orgs())
