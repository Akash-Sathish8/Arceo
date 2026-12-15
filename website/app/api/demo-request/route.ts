import { NextResponse } from "next/server";

/**
 * Demo-request intake.
 *
 * Replaces the previous client-side `mailto:` submit, which fired a success
 * state unconditionally — a visitor with no mail handler saw "we'll get back
 * to you" while nothing was sent and nothing reached us.
 *
 * Delivery is operator-configured and best-effort, every configured sink:
 *   1. Email to ARCEO_CONTACT_EMAIL via Resend (RESEND_API_KEY + EMAIL_FROM)
 *   2. Stored in the app database: POST ${BACKEND_URL}/api/site/lead with
 *      X-Site-Secret (SITE_LEAD_SECRET); read with `python -m jobs.list_leads`
 *   3. ARCEO_DEMO_WEBHOOK  — Slack-compatible incoming webhook
 *   4. structured server log — always, as the backstop
 * A "topic" of "security" (from /.well-known/security.txt and /trust) marks a
 * security report or IT question.
 *
 * The route only reports success when the lead has been durably recorded
 * somewhere we control. If every configured sink fails, it returns 502 and the
 * form shows the direct-email fallback instead of a false confirmation.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WEBHOOK = process.env.ARCEO_DEMO_WEBHOOK;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const EMAIL_FROM = process.env.EMAIL_FROM ?? "Arceo <team@arceoai.app>";
const BACKEND_URL = process.env.BACKEND_URL;
const SITE_LEAD_SECRET = process.env.SITE_LEAD_SECRET;
const CONTACT_EMAIL = process.env.ARCEO_CONTACT_EMAIL ?? "akakash.sathish@gmail.com";

const MAX = { name: 120, email: 200, company: 160, role: 120, message: 4000 } as const;

// Simple per-instance rate limit. Resets on cold start; enough to stop a bot
// hammering a marketing form, and it never blocks a real submission.
const RATE_LIMIT = { windowMs: 60_000, max: 5 };
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT.windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT.max;
}

function clean(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export async function POST(req: Request) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    "unknown";

  if (rateLimited(ip)) {
    return NextResponse.json(
      { ok: false, error: "Too many requests. Try again in a minute." },
      { status: 429 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Malformed request." }, { status: 400 });
  }

  // Honeypot: a hidden field only a bot fills in. Accept and discard silently.
  if (clean(body.website, 200)) return NextResponse.json({ ok: true });

  const lead = {
    name: clean(body.name, MAX.name),
    email: clean(body.email, MAX.email),
    company: clean(body.company, MAX.company),
    role: clean(body.role, MAX.role),
    message: clean(body.message, MAX.message),
    topic: clean(body.topic, 20) === "security" ? "security" : "demo",
  };
  const heading = lead.topic === "security" ? "Security / IT question" : "Demo request";

  if (!lead.name || !lead.email) {
    return NextResponse.json(
      { ok: false, error: "Name and work email are required." },
      { status: 400 }
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(lead.email)) {
    return NextResponse.json(
      { ok: false, error: "That email address doesn't look right." },
      { status: 400 }
    );
  }

  const receivedAt = new Date().toISOString();
  let delivered = false;
  let emailed = false;

  if (RESEND_API_KEY) {
    const lines = [
      `Name: ${lead.name}`, `Email: ${lead.email}`, `Company: ${lead.company || "-"}`, `Role: ${lead.role || "-"}`,
      "", lead.message || "(no message)",
    ];
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: EMAIL_FROM,
          to: [CONTACT_EMAIL],
          reply_to: lead.email,
          subject: `Arceo ${heading.toLowerCase()}: ${lead.name}${lead.company ? ` (${lead.company})` : ""}`.replace(/\s+/g, " "),
          text: lines.join("\n"),
        }),
        signal: AbortSignal.timeout(8000),
      });
      emailed = res.ok;
      if (!res.ok) console.error("[demo-request] email rejected", { status: res.status, receivedAt });
    } catch (err) {
      console.error("[demo-request] email failed", { err: String(err), receivedAt });
    }
  }

  let stored = false;
  if (BACKEND_URL && SITE_LEAD_SECRET) {
    try {
      const res = await fetch(`${BACKEND_URL.replace(/\/$/, "")}/api/site/lead`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Site-Secret": SITE_LEAD_SECRET },
        body: JSON.stringify({
          topic: lead.topic, name: lead.name, email: lead.email, company: lead.company || null,
          role: lead.role || null, message: lead.message || null, emailed,
        }),
        signal: AbortSignal.timeout(8000),
      });
      stored = res.ok;
      if (!res.ok) console.error("[demo-request] store rejected", { status: res.status, receivedAt });
    } catch (err) {
      console.error("[demo-request] store failed", { err: String(err), receivedAt });
    }
  }

  if (WEBHOOK) {
    try {
      const res = await fetch(WEBHOOK, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: [
            `*New Arceo ${heading.toLowerCase()}*`,
            `*Name:* ${lead.name}`,
            `*Email:* ${lead.email}`,
            `*Company:* ${lead.company || "-"}`,
            `*Role:* ${lead.role || "-"}`,
            "",
            lead.message || "(no message)",
          ].join("\n"),
        }),
        signal: AbortSignal.timeout(8000),
      });
      delivered = res.ok;
      if (!res.ok) {
        console.error("[demo-request] webhook rejected", { status: res.status, receivedAt });
      }
    } catch (err) {
      console.error("[demo-request] webhook failed", { err: String(err), receivedAt });
    }
  }

  // Always log: the last-resort record.
  console.log(
    "[demo-request] lead",
    JSON.stringify({ ...lead, receivedAt, ip, deliveredToWebhook: delivered, emailed, stored })
  );

  // A sink is set up but none took the message: say so, and the form offers email instead.
  const configured = Boolean(RESEND_API_KEY || (BACKEND_URL && SITE_LEAD_SECRET) || WEBHOOK);
  if (configured && !(emailed || stored || delivered)) {
    return NextResponse.json(
      { ok: false, error: "We couldn't send that just now.", contactEmail: CONTACT_EMAIL },
      { status: 502 }
    );
  }
  return NextResponse.json({ ok: true, contactEmail: CONTACT_EMAIL });
}
