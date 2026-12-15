import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

/* The page an IT reviewer reads before their company uses Arceo Prompts.
   Plain facts about how it works today; keep it true when the product changes
   (sources: backend/prompts/team_router.py, encryption.py, alembic 0002/0021,
   docs/DATA_RETENTION.md). */

export const metadata: Metadata = {
  title: "Trust",
  description: "How Arceo keeps your team's prompts private: isolation, access, encryption, retention and who processes your data.",
  alternates: { canonical: "/trust" },
};

const SECTIONS: { title: string; items: React.ReactNode[] }[] = [
  {
    title: "Your company stays separate",
    items: [
      "Every request is tied to one company, and the database enforces it too: Postgres row-level security means a query can only read your company's rows.",
      "Sharing outside your company is off by default. An admin turns it on, and other companies only see what you share if they have it on as well.",
      "Drafts stay private to the person who wrote them.",
    ],
  },
  {
    title: "Who can get in",
    items: [
      "People join with an invite link from your admin. Links expire (7 or 30 days), have a use limit, and can be locked to your email domain.",
      "Three roles: admin (people and settings), editor (write and share), viewer (use only). Roles are enforced on the server.",
      "Removing someone ends their sessions and their AI-app connections at once.",
      "Passwords are hashed with bcrypt. Sessions last 24 hours. Sign-in and invite links are rate limited.",
    ],
  },
  {
    title: "Encryption",
    items: [
      "All traffic uses HTTPS (TLS), with HSTS.",
      "The database is encrypted at rest by our provider. Text a person fills in and sends to an AI app, workflow run output, audit details and stored keys are also encrypted by Arceo with a separate key held outside the database.",
      "API keys your company adds for its own AI models are encrypted the same way and never shown again.",
    ],
  },
  {
    title: "AI models",
    items: [
      "Arceo checks prompts for risky content with rules first. The optional AI check and Compare send prompt text to Anthropic's API.",
      "Anthropic does not train on API data under its commercial terms. Your company can use its own Anthropic or OpenAI key instead.",
    ],
  },
  {
    title: "Your data, your call",
    items: [
      "An admin can export everything (prompts, versions, workflows, people) as JSON, or the prompts as CSV, at any time.",
      "An admin can delete the company. Everything in it is removed at once. A record of who did what (the audit trail) is append-only and is kept.",
      "Database backups expire on our provider's restore window.",
    ],
  },
  {
    title: "Where it runs",
    items: [
      "The app and API run on Vercel, and the database on Neon (Postgres), both in the US (East).",
      <Link key="s" href="/subprocessors" className="underline underline-offset-2">See every company that processes your data.</Link>,
    ],
  },
];

export default function TrustPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-8 sm:pt-20 sm:pb-10">
          <h1 className="max-w-[20ch] text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">
            Your prompts stay yours.
          </h1>
          <p className="mt-5 max-w-[560px] text-[17px] leading-relaxed text-ink-2">
            How Arceo Prompts protects your team&apos;s data. Written for IT reviewers.
          </p>
        </section>
        <section className="container-site grid gap-10 pb-16 sm:grid-cols-2 sm:pb-24">
          {SECTIONS.map((s) => (
            <div key={s.title}>
              <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-ink">{s.title}</h2>
              <ul className="mt-3 space-y-2 text-[15px] leading-relaxed text-ink-2">
                {s.items.map((t, i) => (
                  <li key={i} className="flex gap-2"><span aria-hidden className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-ink-3" />{t}</li>
                ))}
              </ul>
            </div>
          ))}
          <div className="sm:col-span-2">
            <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-ink">Questions from your IT team</h2>
            <p className="mt-3 max-w-[640px] text-[15px] leading-relaxed text-ink-2">
              We answer security questionnaires and join review calls. To report a security problem or ask a question,{" "}
              <Link href="/book-demo?topic=security" className="underline underline-offset-2">write to us</Link>.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
