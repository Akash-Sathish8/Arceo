"""Print the website's stored contact-form messages, newest first.

    DATABASE_URL=<owner or app URL> python -m jobs.list_leads [N]
"""
import sys

import db as _db
from db import get_db


def main(n: int = 50) -> None:
    _db.current_org.set("system")
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM site_leads ORDER BY created_at DESC LIMIT %s", (n,)).fetchall()
    for r in rows:
        print(f"{r['created_at'][:16]}  [{r['topic']}]  {r['name']} <{r['email']}>"
              f"  {r['company'] or ''}  emailed={r['emailed']}")
        if r["message"]:
            print("    " + r["message"].replace("\n", "\n    "))
    print(f"{len(rows)} shown")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 50)
