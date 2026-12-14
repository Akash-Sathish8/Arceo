"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/* What row-level security does to one query, shown on a few rows. The policy
   text is alembic 0002's org_isolation predicate. */

const COMPANIES = [
  { id: "acme", name: "Acme" },
  { id: "northwind", name: "Northwind" },
] as const;

const AGENTS = [
  { org: "acme", name: "Acme Support Copilot", score: 62 },
  { org: "northwind", name: "Invoice Chaser", score: 58 },
  { org: "acme", name: "Incident Response Copilot", score: 81 },
  { org: "northwind", name: "Warehouse Reorder Bot", score: 71 },
  { org: "acme", name: "Meeting Scheduler", score: 4 },
];

export default function TenantWall() {
  const [as, setAs] = useState<(typeof COMPANIES)[number]["id"]>("acme");
  const visible = AGENTS.filter((a) => a.org === as);
  return (
    <div className="overflow-hidden rounded-lg border bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <span className="mr-1 text-[13px] text-ink-3">Signed in as</span>
        {COMPANIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setAs(c.id)}
            aria-pressed={as === c.id}
            className={cn("h-8 rounded-md border px-3 text-[13px]", as === c.id ? "border-ink bg-ink text-white" : "text-ink-2 hover:bg-line-soft")}
          >
            {c.name}
          </button>
        ))}
      </div>
      <div className="border-b bg-page px-4 py-2.5 font-mono text-[12px] text-ink-3">
        SET app.current_org = &apos;{as}&apos;; SELECT name FROM agents;
      </div>
      <ul>
        {AGENTS.map((a) => {
          const shown = a.org === as;
          return (
            <li key={a.name} className={cn("flex items-center justify-between gap-3 border-b px-4 py-2.5 text-[14px] last:border-b-0 transition-opacity", shown ? "text-ink" : "text-ink-4 opacity-50")}>
              <span className={cn(!shown && "line-through decoration-ink-4")}>{a.name}</span>
              <span className="text-[12.5px] text-ink-3">{shown ? "returned" : "filtered by Postgres"}</span>
            </li>
          );
        })}
      </ul>
      <div className="border-t px-4 py-3 text-[13.5px] text-ink-3">
        {visible.length} rows back. The other company&apos;s rows never leave the database.
      </div>
    </div>
  );
}
