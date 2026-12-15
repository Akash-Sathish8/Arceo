import { KeyRound, Lock, X } from "lucide-react";
import { PANEL, a } from "@/components/explainer/anim";

/* Each scene draws one fact from the code:
   - Conversation: sdk/arceo/_capture.py report_llm_call sends the model, message
     roles (no content), tool names and token usage. capture_prompts adds the
     system prompt only.
   - History: backend/db.py audit_entry_hash chains each row to the one before;
     /api/audit/verify walks it; alembic 0007 makes the table append-only.
   - Companies: alembic 0002 row-level security on every tenant table.
   - Keys: backend/vault.py, a fresh data key per credential, AES-256-GCM,
     wrapped by a master key held outside the database. */

export function ConversationScene() {
  return (
    <div className="flex w-full max-w-[500px] flex-col items-center">
      <div className="xp-a rounded-md border bg-white px-4 py-2 text-[14px] font-semibold text-ink shadow-sm" style={a(0)}>
        Your agent
      </div>
      <div className="relative h-9 w-full" aria-hidden>
        <span className="xp-a absolute left-1/2 top-0 h-4 w-px origin-top bg-ink-4" style={a(300, "xp-grow-y", 250)} />
        <span className="xp-a absolute left-1/4 right-1/2 top-4 h-px origin-right bg-ink-4" style={a(500, "xp-grow-x", 250)} />
        <span className="xp-a absolute left-1/4 top-4 h-5 w-px origin-top bg-ink-4" style={a(700, "xp-grow-y", 200)} />
        <span className="xp-a absolute left-1/2 right-1/4 top-4 h-px origin-left bg-ink-4" style={a(1300, "xp-grow-x", 250)} />
        <span className="xp-a absolute right-1/4 top-4 h-5 w-px origin-top bg-ink-4" style={a(1500, "xp-grow-y", 200)} />
      </div>
      <div className="grid w-full grid-cols-2 gap-3">
        <div className="xp-a flex min-w-0 flex-col rounded-lg border bg-white p-3 shadow-sm" style={a(850, "xp-pop", 350)}>
          <div className="text-[13px] font-semibold text-ink">Claude or OpenAI</div>
          <div className="text-[12px] text-ink-3">gets the conversation</div>
          <div className="mt-3 flex flex-col gap-1.5 text-[12px] leading-snug">
            <span className="w-fit max-w-[95%] rounded-md bg-line-soft px-2 py-1 text-ink-2">My order arrived broken.</span>
            <span className="ml-auto w-fit max-w-[95%] rounded-md bg-ink px-2 py-1 text-white">Sorry about that. A new one ships today.</span>
          </div>
        </div>
        <div className="xp-a flex min-w-0 flex-col rounded-lg border bg-white p-3 shadow-sm" style={a(1700, "xp-pop", 350)}>
          <div className="text-[13px] font-semibold text-ink">Arceo</div>
          <div className="text-[12px] text-ink-3">gets the numbers</div>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-1 font-mono text-[11px] leading-snug">
            <dt className="text-ink-4">model</dt><dd className="truncate text-ink-2">claude-sonnet-4-6</dd>
            <dt className="text-ink-4">usage</dt><dd className="truncate text-ink-2">1,240 in, 310 out</dd>
            <dt className="text-ink-4">tools</dt><dd className="truncate text-ink-2">get_ticket</dd>
          </dl>
          <div className="xp-a mt-3 flex items-center gap-1.5 text-[12px] font-medium text-critical" style={a(2400, "xp-pop", 300)}>
            <X className="size-3.5" strokeWidth={2.5} /> No messages
          </div>
        </div>
      </div>
    </div>
  );
}

const ROWS = [
  { who: "maya@acme.co", what: "Created agent Acme Support Copilot", hash: "89e67c" },
  { who: "maya@acme.co", what: "Required approval on sending email", hash: "c3be9a" },
  { who: "ben@acme.co", what: "Set budget to $3,500 a month", edit: "Set budget to $9,000 a month", hash: "ecc021" },
  { who: "ben@acme.co", what: "Added an Anthropic key", hash: "3d117b" },
  { who: "maya@acme.co", what: "Created an API key", hash: "82a352" },
];

export function HistoryScene() {
  return (
    <div className={PANEL}>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <span className="text-[13px] font-semibold text-ink">History</span>
        <span className="hidden text-[12px] text-ink-4 sm:inline">each entry sealed to the one before</span>
      </div>
      <ol className="px-4 py-2">
        {ROWS.map((r, i) => {
          const broken = i >= 2;
          return (
            <li key={r.hash} className="xp-a relative flex items-center gap-3 py-1.5 sm:py-2" style={a(100 + i * 120)}>
              <span className="relative flex size-5 shrink-0 items-center justify-center">
                <span className="size-2 rounded-full bg-ink-4" />
                {broken && <span className="xp-a absolute size-2 rounded-full bg-critical" style={a(2100 + (i - 2) * 150, "xp-pop", 250)} />}
                {i < ROWS.length - 1 && <span className="absolute top-[calc(50%+6px)] h-[calc(100%+6px)] w-px bg-line-soft" style={{ background: "var(--border)" }} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11.5px] text-ink-4">{r.who}</span>
                <span className="relative block text-[13.5px] text-ink">
                  {r.edit ? (
                    <>
                      <span className="xp-a block" style={a(1300, "xp-dim", 200)}>{r.what}</span>
                      <span className="xp-a absolute inset-x-0 top-0 block bg-white font-medium text-critical" style={a(1400, "xp-type", 450)}>{r.edit}</span>
                    </>
                  ) : (
                    r.what
                  )}
                </span>
              </span>
              <span className="relative font-mono text-[11px] text-ink-4">
                {r.hash}
                {broken && (
                  <span className="xp-a absolute inset-0 bg-white text-critical" style={a(2100 + (i - 2) * 150, "xp-fade", 200)}>
                    {r.hash}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="xp-a border-t bg-critical-bg px-4 py-3 text-[13px] font-medium text-critical" style={a(2700, "xp-pop", 300)}>
        Check failed at entry 3. Nothing after it can be trusted.
      </div>
    </div>
  );
}

const AGENTS = [
  { org: "Acme", name: "Support Copilot" },
  { org: "Northwind", name: "Invoice Bot" },
  { org: "Acme", name: "Sales Outreach" },
  { org: "Northwind", name: "Ops Runner" },
  { org: "Acme", name: "Meeting Scheduler" },
];

export function CompaniesScene() {
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-3">
      <div className="xp-a w-fit rounded-md bg-ink px-3 py-1.5 text-[13px] font-medium text-white" style={a(200, "xp-pop", 300)}>
        Acme asks for its agents
      </div>
      <div className={PANEL}>
        <div className="border-b px-4 py-2.5 text-[12px] text-ink-4">One database, every company</div>
        <ul className="px-2 py-1.5">
          {AGENTS.map((r, i) => (
            <li
              key={r.name}
              className="xp-a flex items-center justify-between rounded-md px-2 py-2"
              style={r.org === "Acme" ? a(400 + i * 90) : { animation: `xp-in 450ms cubic-bezier(0.22,1,0.36,1) ${400 + i * 90}ms both, xp-dim 400ms ease 1300ms both` }}
            >
              <span className="text-[13.5px] text-ink">{r.name}</span>
              <span
                className={
                  r.org === "Acme"
                    ? "rounded-sm bg-line-soft px-1.5 py-0.5 text-[11.5px] font-medium text-ink-2"
                    : "rounded-sm border px-1.5 py-0.5 text-[11.5px] font-medium text-ink-3"
                }
              >
                {r.org}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="xp-a text-[13px] text-ink-2" style={a(1900, "xp-fade")}>
        3 rows come back. Northwind&apos;s never leave the database.
      </div>
    </div>
  );
}

const KEYS = [
  { name: "Stripe", hint: "sk_live_••••4f2a" },
  { name: "Anthropic", hint: "sk-ant-••••91c0" },
  { name: "SendGrid", hint: "SG.••••7d1e" },
];

export function KeysScene() {
  return (
    <div className="flex w-full max-w-[460px] flex-col items-stretch gap-3">
      <div className={PANEL}>
        <ul className="divide-y">
          {KEYS.map((k, i) => (
            <li key={k.name} className="xp-a flex items-center gap-3 px-4 py-3" style={a(100 + i * 120)}>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-medium text-ink">{k.name}</span>
                <span className="block font-mono text-[11.5px] text-ink-4">{k.hint}</span>
              </span>
              <span className="xp-a flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] text-ink-2" style={a(800 + i * 300, "xp-pop", 300)}>
                <Lock className="size-3.5" /> its own key
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="relative -my-3 h-6 w-full" aria-hidden>
        <span className="xp-a absolute left-1/2 top-0 h-full w-px origin-bottom bg-ink-4" style={a(1900, "xp-grow-y", 250)} />
      </div>
      <div className="xp-a mx-auto flex w-fit items-center gap-2 rounded-lg border border-ink bg-white px-3 py-2 shadow-sm" style={a(2100, "xp-pop", 350)}>
        <KeyRound className="size-4 text-ink" />
        <span className="text-[13px] text-ink">
          <span className="font-semibold">Master key</span> <span className="text-ink-3">kept outside the database</span>
        </span>
      </div>
    </div>
  );
}
