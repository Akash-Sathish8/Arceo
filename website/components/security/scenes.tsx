import { ArrowDown, Ban, Clock, ShieldCheck } from "lucide-react";
import { PANEL, a } from "@/components/explainer/anim";

/* Each scene draws one thing the product does, with its own catalog and rules:
   - Actions and their risks: backend/authority/action_mapper.py (stripe.get_customer
     touches_pii; stripe.create_refund moves_money, irreversible; stripe.delete_customer
     deletes_data, irreversible; email.send_email via SendGrid sends_external).
   - Score: backend/authority/graph.py, 0-100, irreversible actions weigh 2x;
     bands Low <40, Medium 40-59, High 60-79, Critical 80+ (lib/demo.ts band()).
     62 is Acme Support Copilot's score in lib/demo.ts AGENTS.
   - Chain: backend/authority/chain_detector.py pii-exfil (touches_pii then
     sends_external, critical).
   - Rules: backend/authority/enforcement.py, BLOCK / REQUIRE_APPROVAL / ALLOW. */

const AGENT = "Acme Support Copilot";

const ACTIONS = [
  { name: "stripe.get_customer", risk: "Reads personal data", undo: true },
  { name: "stripe.create_refund", risk: "Moves money", undo: false },
  { name: "stripe.delete_customer", risk: "Deletes data", undo: false },
  { name: "sendgrid.send_email", risk: "Sends outside your company", undo: false },
];

export function ActionsScene() {
  return (
    <div className={PANEL}>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <span className="text-[13px] font-semibold text-ink">{AGENT}</span>
        <span className="text-[12px] text-ink-4">What it can do</span>
      </div>
      <ul className="divide-y">
        {ACTIONS.map((x, i) => (
          <li key={x.name} className="xp-a flex items-center justify-between gap-3 px-4 py-3" style={a(150 + i * 140)}>
            <span className="min-w-0 truncate font-mono text-[12px] text-ink">{x.name}</span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">
              <span className="xp-a text-[12.5px] font-medium text-ink-2" style={a(900 + i * 160, "xp-pop", 300)}>
                {x.risk}
              </span>
              {!x.undo && (
                <span className="xp-a text-[11.5px] text-critical" style={a(1000 + i * 160, "xp-fade", 300)}>
                  Can&apos;t be undone
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SCORE = 62;

export function ScoreScene() {
  const r = 52;
  const c = 2 * Math.PI * r;
  const parts = ["Moves money", "Deletes data", "Sends outside", "Reads personal data"];
  return (
    <div className={PANEL}>
      <div className="flex flex-col items-center px-4 pb-5 pt-6">
        <div className="relative">
          <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden>
            <circle cx="70" cy="70" r={r} fill="none" stroke="#F4F4F5" strokeWidth="10" />
            <circle
              className="xp-a"
              cx="70" cy="70" r={r} fill="none" stroke="#EA580C" strokeWidth="10" strokeLinecap="round"
              strokeDasharray={`${c} ${c}`} transform="rotate(-90 70 70)"
              style={a(200, "xp-dash", 1300, { "--c": c, strokeDashoffset: c * (1 - SCORE / 100) })}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="xp-a text-[34px] font-semibold tabular-nums tracking-[-0.02em] text-ink" style={a(700, "xp-fade", 400)}>
              {SCORE}
            </span>
            <span className="text-[11.5px] text-ink-4">of 100</span>
          </div>
        </div>
        <div className="mt-2 text-[13px] text-ink-3">{AGENT}</div>
        <div className="xp-a mt-1 rounded-md border border-high-line bg-high-bg px-2 py-0.5 text-[12.5px] font-medium text-high" style={a(1500, "xp-pop", 300)}>
          High blast radius
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-1.5">
          {parts.map((p, i) => (
            <span key={p} className="xp-a rounded-md border px-2 py-1 text-[12px] text-ink-2" style={a(1800 + i * 110)}>
              {p}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ChainScene() {
  const steps = [
    { name: "stripe.get_customer", risk: "Reads personal data" },
    { name: "sendgrid.send_email", risk: "Sends outside your company" },
  ];
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-3">
      <div className={PANEL}>
        <div className="flex flex-col items-center gap-1 px-4 py-4">
          {steps.map((s, i) => (
            <div key={s.name} className="contents">
              {i > 0 && (
                <ArrowDown className="xp-a size-4 text-ink-4" style={a(700, "xp-fade", 300)} />
              )}
              <div className="xp-a w-full rounded-md border px-3 py-2.5" style={a(i === 0 ? 150 : 900)}>
                <div className="font-mono text-[12px] text-ink">{s.name}</div>
                <div className="text-[12px] text-ink-3">{s.risk}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="xp-a rounded-lg border border-critical-line bg-critical-bg p-3 text-[13px] leading-snug" style={a(1700, "xp-pop", 300)}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-critical">Customer data sent outside</span>
          <span className="rounded-sm border border-critical-line bg-white px-1.5 py-0.5 text-[11.5px] font-medium text-critical">Critical</span>
        </div>
        <div className="mt-1 text-ink-2">Each step is fine alone. In this order, customer data can leak.</div>
      </div>
    </div>
  );
}

export function RulesScene() {
  const calls = [
    { name: "sendgrid.send_email", to: "Waiting for OK", Icon: Clock, tone: "text-high border-high-line bg-high-bg" },
    { name: "stripe.delete_customer", to: "Blocked", Icon: Ban, tone: "text-critical border-critical-line bg-critical-bg" },
  ];
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-3">
      <div className={PANEL}>
        <div className="border-b px-4 py-3 text-[13px] font-semibold text-ink">Rules for {AGENT}</div>
        <ul className="divide-y text-[13px]">
          <li className="xp-a flex items-center justify-between gap-3 px-4 py-2.5" style={a(150)}>
            <span className="font-mono text-[12px] text-ink">sendgrid.send_email</span>
            <span className="text-ink-2">Ask a person first</span>
          </li>
          <li className="xp-a flex items-center justify-between gap-3 px-4 py-2.5" style={a(300)}>
            <span className="font-mono text-[12px] text-ink">stripe.delete_customer</span>
            <span className="text-ink-2">Block</span>
          </li>
        </ul>
      </div>
      <div className="xp-a text-[12.5px] text-ink-3" style={a(1000, "xp-fade")}>While the agent runs</div>
      {calls.map((c, i) => (
        <div key={c.name} className="xp-a flex items-center justify-between gap-3 rounded-lg border bg-white px-4 py-2.5 shadow-sm" style={a(1300 + i * 700, "xp-pop", 300)}>
          <span className="min-w-0 truncate font-mono text-[12px] text-ink">{c.name}</span>
          <span className={`xp-a flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] font-medium ${c.tone}`} style={a(1700 + i * 700, "xp-pop", 250)}>
            <c.Icon className="size-3.5" /> {c.to}
          </span>
        </div>
      ))}
      <div className="xp-a flex items-center gap-1.5 text-[12.5px] text-safe" style={a(3100, "xp-fade")}>
        <ShieldCheck className="size-4" /> Everything else runs as normal
      </div>
    </div>
  );
}
