import { ArrowDown, Ban, Check, Clock } from "lucide-react";
import { PANEL, a } from "@/components/explainer/anim";

/* Each scene draws one thing the product does:
   - Score: backend/authority/graph.py, 0-100, irreversible actions weigh 2x;
     bands Low <40, Medium 40-59, High 60-79, Critical 80+ (lib/demo.ts band()).
     62 is Acme Support Copilot's score in lib/demo.ts AGENTS. Its risks come from
     backend/authority/action_mapper.py (stripe.create_refund moves_money,
     stripe.delete_customer deletes_data, email.send_email sends_external,
     stripe.get_customer touches_pii).
   - Gates: backend/authority/enforcement.py, BLOCK / REQUIRE_APPROVAL / ALLOW with
     param conditions ({"field": "amount", "op": "gt", "value": 100}).
   - Handoffs: GET /api/authority/cross-agent-chains, the chain_detector rules run
     across agents (pii-exfil: one agent touches_pii, the next sends_external).
   - Test run: POST /api/workflows/optimize simulates the workflow and returns the
     risky actions no agent used (overprivileged) and the approval gates the
     cross-agent chains need. */

const AGENT = "Acme Support Copilot";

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

const GATES = [
  { action: "stripe.create_refund", rule: "Ask a person if over $100" },
  { action: "stripe.delete_customer", rule: "Block" },
];

const CALLS = [
  { action: "stripe.create_refund", detail: "$40", to: "Allowed", Icon: Check, tone: "text-safe border-safe-line bg-safe-bg" },
  { action: "stripe.create_refund", detail: "$900", to: "Waiting for OK", Icon: Clock, tone: "text-high border-high-line bg-high-bg" },
  { action: "stripe.delete_customer", detail: "", to: "Blocked", Icon: Ban, tone: "text-critical border-critical-line bg-critical-bg" },
];

export function GateScene() {
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-3">
      <div className={PANEL}>
        <div className="border-b px-4 py-3 text-[13px] font-semibold text-ink">Gates for {AGENT}</div>
        <ul className="divide-y text-[13px]">
          {GATES.map((g, i) => (
            <li key={g.action} className="xp-a flex items-center justify-between gap-3 px-4 py-2.5" style={a(150 + i * 150)}>
              <span className="min-w-0 truncate font-mono text-[12px] text-ink">{g.action}</span>
              <span className="shrink-0 text-ink-2">{g.rule}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="xp-a text-[12.5px] text-ink-3" style={a(900, "xp-fade")}>While the agent runs</div>
      {CALLS.map((c, i) => (
        <div key={i} className="xp-a flex items-center justify-between gap-3 rounded-lg border bg-white px-4 py-2.5 shadow-sm" style={a(1200 + i * 600, "xp-pop", 300)}>
          <span className="min-w-0 truncate font-mono text-[12px] text-ink">
            {c.action} {c.detail && <span className="text-ink-3">{c.detail}</span>}
          </span>
          <span className={`xp-a flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] font-medium ${c.tone}`} style={a(1550 + i * 600, "xp-pop", 250)}>
            <c.Icon className="size-3.5" /> {c.to}
          </span>
        </div>
      ))}
    </div>
  );
}

export function HandoffScene() {
  const agents = [
    { name: "Acme Support Copilot", action: "stripe.get_customer", risk: "Reads personal data" },
    { name: "Sales Outreach Agent", action: "gmail.send_email", risk: "Sends outside" },
  ];
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-3">
      <div className={PANEL}>
        <div className="flex flex-col items-center gap-1 px-4 py-4">
          {agents.map((ag, i) => (
            <div key={ag.name} className="contents">
              {i > 0 && (
                <span className="xp-a flex items-center gap-1.5 py-0.5 text-[11.5px] text-ink-4" style={a(700, "xp-fade", 300)}>
                  <ArrowDown className="size-3.5" /> hands off to
                </span>
              )}
              <div className="xp-a w-full rounded-md border px-3 py-2.5" style={a(i === 0 ? 150 : 950)}>
                <div className="text-[13px] font-semibold text-ink">{ag.name}</div>
                <div className="mt-0.5 flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate font-mono text-[11.5px] text-ink-3">{ag.action}</span>
                  <span className="shrink-0 text-[12px] text-ink-2">{ag.risk}</span>
                </div>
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
        <div className="mt-1 text-ink-2">Each agent is fine alone. Together, customer data can leak.</div>
      </div>
      <div className="xp-a flex items-center justify-between gap-3 rounded-lg border bg-white px-4 py-2.5 text-[13px] shadow-sm" style={a(2500, "xp-pop", 300)}>
        <span className="min-w-0 truncate"><span className="text-ink-3">Gate:</span> <span className="font-mono text-[12px] text-ink">gmail.send_email</span></span>
        <span className="shrink-0 font-medium text-ink">Ask first</span>
      </div>
    </div>
  );
}

const UNUSED = ["stripe.delete_customer", "stripe.create_charge", "hubspot.delete_contact"];

export function TestScene() {
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-3">
      <div className="xp-a w-fit rounded-md bg-ink px-3 py-1.5 text-[13px] font-medium text-white" style={a(150, "xp-pop", 300)}>
        Test run: refund a broken order, then follow up
      </div>
      <div className={PANEL}>
        <div className="flex items-center justify-between border-b px-4 py-3">
          <span className="text-[13px] font-semibold text-ink">Risky actions no agent used</span>
          <span className="text-[12px] text-ink-4">take them away</span>
        </div>
        <ul className="divide-y">
          {UNUSED.map((x, i) => (
            <li key={x} className="xp-a flex items-center justify-between gap-3 px-4 py-2.5" style={a(800 + i * 200)}>
              <span className="min-w-0 truncate font-mono text-[12px] text-ink">{x}</span>
              <span className="xp-a shrink-0 rounded-md border px-2 py-0.5 text-[12px] font-medium text-ink-2" style={a(1500 + i * 200, "xp-pop", 250)}>
                Remove
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="xp-a text-[13px] text-ink-2" style={a(2400, "xp-fade")}>
        1 handoff needs a gate. Everything else the workflow did was safe.
      </div>
    </div>
  );
}
