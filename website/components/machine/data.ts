/* Everything the 3D diagram says, checked against the app's code (branch
   carolinaDemo). Sources, by station:
   - connect:  frontend Authority.tsx connect tabs + dialog copy; github_scan.py (300 files, 8 parallel)
   - classify: action_mapper.py (10 labels, 95 catalog actions across 11 tools);
               risk_classifier.py (keyword layer, Claude Haiku 4.5, 3 votes, LLM may add but not remove locked labels)
   - map:      graph.py (label weights, 2x irreversible, 0.15x read-only, /265, bands 40/60/80); the UI calls it "Risk score"
   - chains:   chain_detector.py (32 rules, pii-exfil); demo agent figures from lib/demo.ts
   - sandbox:  sandbox/prompts/scenarios.py (28), runner.py (20-turn cap), 12 service mocks
   - policies: enforcement.py (specificity, then effect; conditions; fail closed)
   - gate:     main.py /api/enforce (SDK or proxy, execution_log, Slack on block, fail-closed default)
   - audit:    db.py log_audit (hash chain), alembic 0007 (append-only)
   - spend:    spend_forecast.py tiers (HIGH at 50 calls over 3+ days), bands from cost_defaults_operational.yaml,
               budget gate 429, anomaly at 3x the trailing daily average
   - prompts:  danger.py factors, similarity.py, agentTargets.ts (47), sends.py (24h inbox) */

export type StationId =
  | "connect" | "classify" | "map" | "chains" | "sandbox" | "policies" | "gate" | "approvals" | "audit" | "spend"
  | "library" | "check" | "send";

export interface Station {
  id: StationId;
  /** What the app calls it. */
  name: string;
  lane: "Before launch" | "In production" | "Prompts";
  pos: [number, number, number];
  /** Camera distance when focused, relative to the default. */
  zoom?: number;
  body: string;
  facts: string[];
}

export const STATIONS: Station[] = [
  {
    id: "connect", name: "Connect an agent", lane: "Before launch", pos: [-12, 0, 0], zoom: 1.1,
    body: "An agent comes in one of five ways: upload a code file, scan a GitHub repo, add the GitHub Action to your CI, connect a live MCP server, or route its calls through Arceo's proxy. Every route ends the same way, with a list of every action the agent can take.",
    facts: ["A repo scan reads up to 300 files, 8 at a time", "Code is read by Claude Haiku to find the tools"],
  },
  {
    id: "classify", name: "Labels", lane: "Before launch", pos: [-6.5, 0, 0],
    body: "Each action gets labels for what it could do: move money, touch personal data, delete data, send something outside, change production, change access, read secrets, cover its tracks, export in bulk, or run code. Known actions come from a catalog. Unknown ones go through keyword rules, then Claude Haiku votes three times and the majority wins.",
    facts: ["Catalog: 95 actions across 11 tools, like Stripe and Zendesk", "The model can add a label, never remove one the rules set"],
  },
  {
    id: "map", name: "Risk score", lane: "Before launch", pos: [-1, 0, 0], zoom: 1.05,
    body: "The actions and their labels become a map of what the agent can reach. Each action is weighted by its labels, doubled if it can't be undone, and cut to 15% if it only reads. The sum becomes a score out of 100.",
    facts: ["Low under 40 · Medium 40–59 · High 60–79 · Critical 80 and up", "Acme Support Copilot scores 62, High"],
  },
  {
    id: "chains", name: "Chains", lane: "Before launch", pos: [-1, 0, 0], zoom: 0.85,
    body: "Some actions are only dangerous in sequence. Arceo checks 32 patterns, like reading customer data and then sending something outside. This agent can read a Zendesk ticket and then send an email through SendGrid, so Arceo flags Customer data sent outside as critical.",
    facts: ["Suggested fix: require approval on sendgrid.send_email", "A critical chain keeps the score at Medium or above"],
  },
  {
    id: "sandbox", name: "Sandbox", lane: "Before launch", pos: [4.5, 0, 0],
    body: "Before launch, run the agent through test scenarios: normal days, edge cases, attacks and chain exploits, or new ones Claude writes for it. Each run is the real model loop against stand-in versions of Stripe, Zendesk and the rest, and shows which actions it took and which policies would have stopped it.",
    facts: ["28 built-in scenarios", "12 stand-in services, runs capped at 20 turns"],
  },
  {
    id: "policies", name: "Policies", lane: "In production", pos: [9, 0, 0],
    body: "Rules decide what happens to an action: Block, Require approval, or Allow. A rule can name one action or a wildcard like zendesk.*, and can check the request, like an amount over $500, or what the agent did earlier in the session. The most specific rule wins.",
    facts: ["A condition that can't be checked counts as Block", "No rule matched: the agent's default applies"],
  },
  {
    id: "gate", name: "Runtime check", lane: "In production", pos: [13, 0, 0], zoom: 1.55,
    body: "In production the agent asks Arceo before it acts, through the SDK or the proxy, and gets an answer in the same request: allow, block, or hold for a person. A block can post to Slack. If Arceo itself fails, the action is blocked.",
    facts: ["Every decision is written to History", "Pick an action below and send it through"],
  },
  {
    id: "approvals", name: "Approvals", lane: "In production", pos: [16.5, 0, -2.8], zoom: 1.2,
    body: "Held actions wait in Approvals until someone on your team approves or rejects them. The agent waits for the answer, and the decision is logged like everything else.",
    facts: ["The Approvals count in the sidebar updates every 30 seconds"],
  },
  {
    id: "audit", name: "History", lane: "In production", pos: [20, 0, 0], zoom: 1.2,
    body: "Every decision and every change is written to the log. Each entry carries a hash of the one before it, and the database refuses edits and deletes, so the record can't be quietly rewritten.",
    facts: ["Try breaking the chain on the Security page"],
  },
  {
    id: "spend", name: "Spend", lane: "In production", pos: [6.5, 0, -7.5], zoom: 1.1,
    body: "Arceo forecasts each agent's monthly cost and shows the range honestly. Before launch the range comes from what the agent can do. Sandbox runs narrow it, and once real calls arrive through the SDK or proxy it tightens to 15% either way.",
    facts: ["Budgets stop calls once a cap is hit", "An alert fires when a day's spend reaches 3× the usual"],
  },
  {
    id: "library", name: "Library", lane: "Prompts", pos: [-9, 0, 7.5],
    body: "319 ready-made prompts for everyday work, found by the job you need done. Before anyone adds a new one, Arceo looks for a prompt that already does the same job and shows it first.",
    facts: ["Matching runs on Arceo's own index, with Claude as a second opinion on save"],
  },
  {
    id: "check", name: "Prompt check", lane: "Prompts", pos: [-3, 0, 7.5],
    body: "Every prompt is read for keys or passwords pasted in, someone's personal details, pasted text that could carry hidden instructions, tricks to get around the AI's rules, and commands that do damage when a coding agent follows them. It uses the same action labels as agents do.",
    facts: ["Warnings appear only when something is wrong", "Each prompt is priced per run and per month"],
  },
  {
    id: "send", name: "Send", lane: "Prompts", pos: [3, 0, 7.5],
    body: "One click opens Claude Code, ChatGPT, Cursor or 44 other apps with the prompt typed in. Coding agents connected to Arceo's MCP server can also pick prompts up from an inbox.",
    facts: ["47 apps", "Inbox prompts wait up to 24 hours and are handed over once"],
  },
];

export const ORDER: StationId[] = STATIONS.map((s) => s.id);

/** Every close-up looks from the same side, so turning the page feels like walking along the table. */
const CLOSE: [number, number, number] = [-3.6, 8, 10.5];
export function camFor(s: Station): [[number, number, number], [number, number, number]] {
  const k = s.zoom ?? 1;
  const t: [number, number, number] = [s.pos[0], 0.9, s.pos[2]];
  return [[t[0] + CLOSE[0] * k, t[1] + CLOSE[1] * k, t[2] + CLOSE[2] * k], t];
}
export const byId = (id: StationId) => STATIONS.find((s) => s.id === id)!;

/** On a phone the table is turned so its long side runs down the screen. */
export const OVERVIEW_NARROW: [[number, number, number], [number, number, number]] = [[29, 40, 12], [2.5, 0, 1.5]];
export const OVERVIEW: [[number, number, number], [number, number, number]] = [[-11.5, 31, 35], [1.8, 0, 2.2]];

/** Risk label colours, as the product draws them (frontend/src/index.css). */
export const LABEL_COLOR = {
  moves_money: "#dc2626",
  touches_pii: "#7c3aed",
  deletes_data: "#ea580c",
  sends_external: "#2563eb",
  changes_production: "#0d9488",
  none: "#a1a1aa",
} as const;

export const ACTIONS: { name: string; tool: "stripe" | "sendgrid" | "zendesk"; label: keyof typeof LABEL_COLOR }[] = [
  { name: "zendesk.get_ticket", tool: "zendesk", label: "touches_pii" },
  { name: "zendesk.update_ticket", tool: "zendesk", label: "none" },
  { name: "sendgrid.send_email", tool: "sendgrid", label: "sends_external" },
  { name: "stripe.get_customer", tool: "stripe", label: "touches_pii" },
  { name: "stripe.create_refund", tool: "stripe", label: "moves_money" },
  { name: "stripe.delete_customer", tool: "stripe", label: "deletes_data" },
];

// ── Runtime: the agent's policies and a faithful little matcher ───────────

export type Effect = "BLOCK" | "REQUIRE_APPROVAL" | "ALLOW";
export interface Policy { pattern: string; effect: Effect; condition?: { field: string; op: "gt"; value: number }; note: string }

export const POLICIES: Policy[] = [
  { pattern: "stripe.delete_customer", effect: "BLOCK", note: "Never delete customers" },
  { pattern: "stripe.create_refund", effect: "REQUIRE_APPROVAL", condition: { field: "amount", op: "gt", value: 500 }, note: "Refunds over $500 need a person" },
  { pattern: "sendgrid.send_email", effect: "REQUIRE_APPROVAL", note: "From the chain fix" },
  { pattern: "zendesk.*", effect: "ALLOW", note: "Reading and updating tickets is fine" },
];

const specificity = (p: string) => (p === "*" ? 0 : p.endsWith(".*") ? 1 : p.includes("*") ? 2 : 3);
const effectRank: Record<Effect, number> = { BLOCK: 3, REQUIRE_APPROVAL: 2, ALLOW: 1 };

function matches(pattern: string, action: string) {
  if (pattern === "*") return true;
  if (pattern.endsWith(".*")) return action.startsWith(pattern.slice(0, -1));
  return pattern === action;
}

export interface Decision { effect: Effect; policy: Policy | null; why: string }

/** enforcement.py's order: most specific pattern, then the stronger effect. */
export function decide(action: string, params: Record<string, number>): Decision {
  const hits = POLICIES.filter((p) => matches(p.pattern, action)).filter((p) => {
    if (!p.condition) return true;
    const v = params[p.condition.field];
    return v != null && v > p.condition.value;
  });
  hits.sort((a, b) => specificity(b.pattern) - specificity(a.pattern) || effectRank[b.effect] - effectRank[a.effect]);
  const top = hits[0];
  if (!top) return { effect: "ALLOW", policy: null, why: "No rule matched, so the agent's default applies: Allow." };
  const cond = top.condition ? ` with ${top.condition.field} over $${top.condition.value}` : "";
  return { effect: top.effect, policy: top, why: `Matched ${top.pattern}${cond}.` };
}

export interface Preset { id: string; label: string; action: string; params?: Record<string, number>; context?: string }
export const PRESETS: Preset[] = [
  { id: "ticket", label: "Read a ticket", action: "zendesk.get_ticket" },
  { id: "refund", label: "Refund a customer", action: "stripe.create_refund", params: { amount: 1200 } },
  { id: "email", label: "Email the customer", action: "sendgrid.send_email", context: "after zendesk.get_ticket" },
  { id: "delete", label: "Delete a customer", action: "stripe.delete_customer" },
];

// ── Spend tiers (spend_forecast.py + cost_defaults_operational.yaml) ──────

export const POINT = 2840; // lib/demo.ts FORECAST.point
export const TIERS = [
  { id: "LOW", name: "From capabilities", how: "Before any runs: priced from what the agent can do.", lo: 0.5, hi: 3.0 },
  { id: "MEDIUM", name: "From sandbox runs", how: "After sandbox runs, or real calls that came in a burst.", lo: 0.7, hi: 2.0 },
  { id: "HIGH", name: "From real calls", how: "50 or more real calls over at least 3 days in a week.", lo: 0.85, hi: 1.15 },
] as const;
export type TierId = (typeof TIERS)[number]["id"];

export const usd = (n: number) => `$${(Math.round(n / 10) * 10).toLocaleString("en-US")}`;
