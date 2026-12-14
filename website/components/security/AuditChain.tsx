"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

/* A working copy of Arceo's audit hash chain. The hash is the backend's own
   (backend/db.py audit_entry_hash): sha256 over prev_hash, org_id, action,
   resource, detail, user_id, user_email and timestamp joined with "|". The
   verify walk is /api/audit/verify's, and the delete error is the text of the
   trigger in alembic 0007. Nothing here is a mock-up of the idea; it is the
   same arithmetic running in your browser. */

interface Row {
  id: number;
  action: string;
  resource: string | null;
  detail: string;
  user_id: string;
  user_email: string;
  timestamp: string;
  prev_hash: string;
  entry_hash: string;
}

const ORG = "6f1c2a90-3b7e-4d15-9a4e-0c8d2f7b5e31";
const USER = "b84e0c1d-52f3-4a6b-8e9d-1f2a3c4d5e6f";

const SEED: Omit<Row, "prev_hash" | "entry_hash">[] = [
  { id: 1, action: "SIGNUP", resource: null, detail: "New account created", user_id: USER, user_email: "maya@acme.co", timestamp: "2026-12-01T14:02:11.482913" },
  { id: 2, action: "CREATE_AGENT", resource: "acme-support-copilot", detail: "Created agent 'Acme Support Copilot' with 3 tools", user_id: USER, user_email: "maya@acme.co", timestamp: "2026-12-01T14:06:40.117202" },
  { id: 3, action: "CREATE_POLICY", resource: "acme-support-copilot", detail: "REQUIRE_APPROVAL on sendgrid.send_email", user_id: USER, user_email: "maya@acme.co", timestamp: "2026-12-01T14:09:03.950441" },
  { id: 4, action: "BUDGET_SET", resource: "acme-support-copilot", detail: "$3500/mo @ 80%", user_id: USER, user_email: "maya@acme.co", timestamp: "2026-12-02T09:31:27.006518" },
  { id: 5, action: "VAULT_SET_CREDENTIAL", resource: "anthropic", detail: "Credential set/rotated for anthropic", user_id: USER, user_email: "maya@acme.co", timestamp: "2026-12-02T09:33:58.774390" },
  { id: 6, action: "CREATE_API_KEY", resource: "key_8c41", detail: "Key for Acme Support Copilot", user_id: USER, user_email: "maya@acme.co", timestamp: "2026-12-03T16:12:45.230077" },
];

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** backend/db.py audit_entry_hash, line for line. */
function entryHash(prev: string, r: Omit<Row, "prev_hash" | "entry_hash">): Promise<string> {
  return sha256([prev || "", ORG, r.action || "", r.resource || "", r.detail || "", r.user_id || "", r.user_email || "", r.timestamp || ""].join("|"));
}

async function sealed(): Promise<Row[]> {
  const out: Row[] = [];
  let prev = "";
  for (const r of SEED) {
    const h = await entryHash(prev, r);
    out.push({ ...r, prev_hash: prev, entry_hash: h });
    prev = h;
  }
  return out;
}

type Verdict = { valid: true; checked: number } | { valid: false; broken_at: number; checked: number };

/** /api/audit/verify's walk. */
async function verify(rows: Row[]): Promise<{ verdict: Verdict; recomputed: Record<number, string> }> {
  const recomputed: Record<number, string> = {};
  let prev = "";
  for (const r of rows) {
    const expected = await entryHash(prev, r);
    recomputed[r.id] = expected;
    if ((r.prev_hash || "") !== prev || r.entry_hash !== expected) {
      return { verdict: { valid: false, broken_at: r.id, checked: rows.length }, recomputed };
    }
    prev = r.entry_hash;
  }
  return { verdict: { valid: true, checked: rows.length }, recomputed };
}

const short = (h: string) => (h ? h.slice(0, 12) : "''");

export default function AuditChain() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [original, setOriginal] = useState<Row[] | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [recomputed, setRecomputed] = useState<Record<number, string>>({});
  const [checking, setChecking] = useState<number | null>(null);
  const [refused, setRefused] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);

  useEffect(() => {
    sealed().then((r) => { setRows(r); setOriginal(r); });
  }, []);

  const changed = useMemo(() => {
    if (!rows || !original) return false;
    return rows.length !== original.length || rows.some((r, i) => r.detail !== original[i]?.detail);
  }, [rows, original]);

  async function runVerify() {
    if (!rows) return;
    setVerdict(null);
    const { verdict: v, recomputed: rc } = await verify(rows);
    const stop = v.valid ? rows.length : rows.findIndex((r) => r.id === v.broken_at) + 1;
    for (let i = 0; i < stop; i++) {
      setChecking(rows[i].id);
      await new Promise((res) => setTimeout(res, 180));
    }
    setChecking(null);
    setRecomputed(rc);
    setVerdict(v);
  }

  function edit(id: number, detail: string) {
    setVerdict(null);
    setRows((rs) => rs!.map((r) => (r.id === id ? { ...r, detail } : r)));
  }

  function removeAnyway(id: number) {
    setVerdict(null);
    setRefused(null);
    setRows((rs) => rs!.filter((r) => r.id !== id));
  }

  function reset() {
    setRows(original);
    setVerdict(null);
    setRefused(null);
    setEditing(null);
    setRecomputed({});
  }

  if (!rows) {
    return <div className="h-[420px] rounded-lg border bg-white" aria-busy="true" />;
  }

  const brokenIdx = verdict && !verdict.valid ? rows.findIndex((r) => r.id === verdict.broken_at) : -1;

  return (
    <div className="overflow-hidden rounded-lg border bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="text-[14px] font-semibold text-ink">audit_log · Acme</div>
        <div className="flex gap-2">
          {changed && (
            <button onClick={reset} className="h-8 rounded-md border px-3 text-[13px] text-ink-2 hover:bg-line-soft">Put it back</button>
          )}
          <button onClick={runVerify} disabled={checking !== null} className="h-8 rounded-md bg-primary px-3 text-[13px] font-medium text-white disabled:opacity-60">
            Verify the chain
          </button>
        </div>
      </div>

      <ol className="divide-y">
        {rows.map((r, i) => {
          const broken = brokenIdx !== -1 && i >= brokenIdx;
          const isBreak = i === brokenIdx;
          const ok = verdict?.valid || (brokenIdx !== -1 && i < brokenIdx);
          const edited = original && original.find((o) => o.id === r.id)?.detail !== r.detail;
          return (
            <li key={r.id} className={cn("relative px-4 py-3 transition-colors", checking === r.id && "bg-line-soft", isBreak && "bg-critical-bg")}>
              <div className="flex items-start gap-3">
                <span className={cn(
                  "num mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border text-[12px] font-semibold",
                  ok && "border-safe-line bg-safe-bg text-safe",
                  broken && "border-critical-line bg-critical-bg text-critical",
                  !ok && !broken && "text-ink-3",
                )}>{r.id}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-mono text-[12.5px] font-medium text-ink">{r.action}</span>
                    {r.resource && <span className="font-mono text-[12px] text-ink-3">{r.resource}</span>}
                  </div>
                  {editing === r.id ? (
                    <input
                      autoFocus
                      value={r.detail}
                      onChange={(e) => edit(r.id, e.target.value)}
                      onBlur={() => setEditing(null)}
                      onKeyDown={(e) => e.key === "Enter" && setEditing(null)}
                      aria-label={`Detail of row ${r.id}`}
                      className="mt-1 w-full rounded-sm border border-caution-line bg-caution-bg px-1.5 py-0.5 text-[14px] text-ink outline-none"
                    />
                  ) : (
                    <button
                      onClick={() => setEditing(r.id)}
                      className={cn("mt-0.5 block max-w-full text-left text-[14px] leading-snug text-ink-2 [overflow-wrap:anywhere] hover:underline hover:decoration-ink-4 hover:underline-offset-4", edited && "rounded-sm bg-caution-bg text-caution")}
                      title="Edit this entry"
                    >
                      {r.detail}
                    </button>
                  )}
                  <div className="mt-1.5 grid gap-x-4 gap-y-0.5 font-mono text-[11.5px] text-ink-3 sm:grid-cols-2">
                    <span>prev {short(r.prev_hash)}</span>
                    <span className={cn(isBreak && "text-critical")}>
                      hash {short(r.entry_hash)}
                      {isBreak && recomputed[r.id] && r.entry_hash !== recomputed[r.id] && <> ≠ {short(recomputed[r.id])}</>}
                    </span>
                  </div>
                  {refused === r.id && (
                    <div className="mt-2 rounded-md border border-critical-line bg-critical-bg p-2.5">
                      <div className="font-mono text-[12px] leading-relaxed text-critical [overflow-wrap:anywhere]">
                        ERROR: audit_log is append-only (Phase 6): DELETE is not permitted
                      </div>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
                        Postgres refused. The trigger fires for every database account, Arceo&apos;s own included.
                      </p>
                      <button onClick={() => removeAnyway(r.id)} className="mt-2 text-[13px] font-medium text-ink underline underline-offset-4">
                        Remove it anyway, as if someone got past the trigger
                      </button>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => { setRefused(refused === r.id ? null : r.id); setVerdict(null); }}
                  className="shrink-0 rounded-md px-2 py-1 text-[12.5px] text-ink-3 hover:bg-line-soft hover:text-ink"
                  aria-label={`Delete row ${r.id}`}
                >
                  Delete
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      <div aria-live="polite" className={cn(
        "border-t px-4 py-3 text-[14px] leading-relaxed",
        verdict?.valid && "bg-safe-bg text-safe",
        verdict && !verdict.valid && "bg-critical-bg text-critical",
        !verdict && "text-ink-3",
      )}>
        {checking !== null && <>Checking row {checking}…</>}
        {checking === null && !verdict && <>Click any entry to change it, or delete one. Then verify.</>}
        {checking === null && verdict?.valid && <>All {verdict.checked} entries check out.</>}
        {checking === null && verdict && !verdict.valid && (
          <>Broken at row {verdict.broken_at}. A record was altered or removed, and every row after it is unproven.</>
        )}
      </div>
    </div>
  );
}
