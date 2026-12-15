import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { CompaniesScene, ConversationScene, HistoryScene, KeysScene } from "@/components/security/scenes";
import { Button } from "@/components/ui/button";

/* Every line here is checked against the code (sources in
   components/security/scenes.tsx), plus:
   - captured content: alembic 0014_llm_captures (separate, purgeable table)
   - prompt inbox: backend/prompts/sends.py (24h, delivered once, 7-day purge)
   - hosting: docs/DEPLOYMENT_CONTRACT.md §9 (Vercel + Neon Postgres), Dockerfile
   - review: docs/security/backend (2026-07-28), HIGH-001..004 fixed in PRs #124–#126 */

export const metadata: Metadata = {
  title: "Security",
  description:
    "How Arceo handles your data: your conversations stay with you, history can't be quietly changed, companies are kept apart by the database, and every key gets its own lock.",
  alternates: { canonical: "/security" },
};

const STEPS = [
  {
    title: "Your conversations stay with you",
    body: (
      <>
        Arceo&apos;s SDK reports which model ran, how much it used and which tools it called. The messages themselves go
        only to your AI provider. If you send calls through Arceo&apos;s proxy instead, it sees the full request and keeps
        it in a separate table you can clear.
      </>
    ),
    scene: <ConversationScene />,
    ms: 6500,
  },
  {
    title: "Nobody can quietly change the history",
    body: "Every change in Arceo is written down, and each entry is sealed to the one before it. Edit or remove an old entry and the check fails from that point on. The database also refuses edits and deletes outright.",
    scene: <HistoryScene />,
    ms: 6500,
  },
  {
    title: "Companies are kept apart by the database",
    body: "Postgres itself filters every query down to your company. Even a query that forgets to ask for one company can't return another's rows.",
    scene: <CompaniesScene />,
    ms: 5500,
  },
  {
    title: "Every key you add gets its own lock",
    body: "Each key, for Stripe, Anthropic or anything else, is encrypted with its own key (AES-256-GCM). Those are locked by a master key kept outside the database. Your Arceo password is stored as a bcrypt hash.",
    scene: <KeysScene />,
    ms: 5500,
  },
];

export default function SecurityPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[18ch] text-balance text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink sm:text-[56px]">
            How Arceo keeps your data safe.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Four things worth knowing before you connect an agent.
          </p>
        </section>

        <section className="container-site pb-16 sm:pb-24">
          <Explainer steps={STEPS} label="How Arceo keeps your data safe, in four parts" />
        </section>

        <section aria-labelledby="rest" className="border-t bg-white">
          <div className="container-site grid gap-8 py-14 sm:py-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14">
            <h2 id="rest" className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Also worth knowing</h2>
            <dl className="divide-y border-y">
              <div className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[14px] font-semibold text-ink">Hosting</dt>
                <dd className="text-[15px] leading-relaxed text-ink-2">
                  The hosted app runs on Vercel with data in Postgres on Neon. You can also run the same product inside
                  your own network from our Docker image.
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[14px] font-semibold text-ink">Prompts you send</dt>
                <dd className="text-[15px] leading-relaxed text-ink-2">
                  A prompt sent from the library to your coding agent waits up to 24 hours, is handed over once, and is
                  deleted a week after it expires.
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[14px] font-semibold text-ink">Last review</dt>
                <dd className="text-[15px] leading-relaxed text-ink-2">
                  A security review of the backend in July 2026 found no critical issues. The four high-severity findings
                  were fixed in the days after.
                </dd>
              </div>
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
