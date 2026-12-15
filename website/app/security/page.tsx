import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { CompaniesScene, ConversationScene, HistoryScene, KeysScene } from "@/components/security/scenes";
import { Button } from "@/components/ui/button";
import Needs from "@/components/Needs";

/* Every line here is checked against the code (sources in
   components/security/scenes.tsx), plus:
   - captured content: alembic 0014_llm_captures (separate, purgeable table)
   - prompt inbox: backend/prompts/sends.py (24h, delivered once, 7-day purge)
   - hosting: docs/DEPLOYMENT_CONTRACT.md §9 (Vercel + Neon Postgres), Dockerfile
   - review: docs/security/backend (2026-07-28), HIGH-001..004 fixed in PRs #124–#126 */

export const metadata: Metadata = {
  title: "Security",
  description:
    "Your messages go only to your AI provider. Arceo keeps a history no one can quietly change, keeps each company's data apart in the database, and encrypts every key you store with its own key.",
  alternates: { canonical: "/security" },
};

const STEPS = [
  {
    title: "Your messages go to your AI provider",
    body: (
      <>
        By default, Arceo gets only the model, the usage and the tools your agent called. If you send calls through Arceo, it
        keeps the full request in a separate table you can clear.
      </>
    ),
    scene: <ConversationScene />,
    ms: 6500,
  },
  {
    title: "No one can quietly change the history",
    body: "Arceo records every change and links each entry to the one before. Change an old entry and the check fails from there on. The database also refuses edits and deletes.",
    scene: <HistoryScene />,
    ms: 6500,
  },
  {
    title: "Other companies can't see your data",
    body: "The database limits every query to your company. A query that forgets to ask still can't return another company's rows.",
    scene: <CompaniesScene />,
    ms: 5500,
  },
  {
    title: "Every key you store has its own lock",
    body: "Arceo encrypts each key you add, for Stripe, Anthropic or anything else, with a key of its own. A master key kept outside the database locks those.",
    scene: <KeysScene />,
    ms: 5500,
  },
];

const NEEDS = ["Nothing. All of this is on from the start."];

const DETAILS = [
  ["Encryption", "AES-256-GCM, with a separate key for each stored secret. Passwords are bcrypt hashes."],
  ["Hosting", "Vercel, with data in Postgres on Neon. Or run Arceo on your own servers from our Docker image."],
  ["Sent prompts", "Kept up to 24 hours, handed over once, and deleted a week after they expire."],
  ["Last review", "July 2026. No critical issues. We fixed all four high-severity findings within days."],
] as const;

export default function SecurityPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[20ch] text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">
            How Arceo keeps your data safe.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Arceo collects as little as it can and locks up what it keeps.
          </p>
          <Needs items={NEEDS} />
        </section>

        <section className="container-site pb-16 sm:pb-24">
          <Explainer steps={STEPS} label="How Arceo keeps your data safe, in four parts" />
        </section>

        <section aria-labelledby="details" className="border-t bg-white">
          <div className="container-site grid gap-8 py-14 sm:py-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14">
            <h2 id="details" className="text-[22px] font-semibold tracking-[-0.02em] text-ink">The details</h2>
            <dl className="divide-y border-y">
              {DETAILS.map(([term, text]) => (
                <div key={term} className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                  <dt className="text-[14px] font-semibold text-ink">{term}</dt>
                  <dd className="text-[15px] leading-relaxed text-ink-2">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="container-site flex flex-col gap-5 py-14 sm:flex-row sm:items-center sm:justify-between sm:py-16">
          <p className="max-w-[560px] text-[18px] leading-relaxed text-ink">
            We send the full July 2026 review to anyone evaluating Arceo.
          </p>
          <Button asChild className="h-11 w-fit px-5 text-[15px]">
            <Link href="/book-demo">Ask for the report</Link>
          </Button>
        </section>
      </main>
      <Footer />
    </>
  );
}
