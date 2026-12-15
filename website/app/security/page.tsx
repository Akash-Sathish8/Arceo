import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { GateScene, HandoffScene, ScoreScene, TestScene } from "@/components/security/scenes";
import { Button } from "@/components/ui/button";

/* Security = gating agents and securing workflows: each agent's blast radius,
   gates on its risky actions, checks on the handoffs between agents, and a
   test run of the whole workflow (sources in components/security/scenes.tsx). How Arceo handles its own customers'
   data is the short list underneath. Every line there is checked against the code:
   - SDK capture: sdk/arceo/_capture.py report_llm_call (model, roles, tool names, usage; no content)
   - audit chain: backend/db.py audit_entry_hash, alembic 0007 append-only
   - companies: alembic 0002 row-level security on every tenant table
   - keys: backend/vault.py, AES-256-GCM, a data key per credential, master key outside the DB
   - hosting: docs/DEPLOYMENT_CONTRACT.md §9 (Vercel + Neon Postgres), Dockerfile
   - review: docs/security/backend (2026-07-28), HIGH-001..004 fixed in PRs #124–#126 */

export const metadata: Metadata = {
  title: "Security",
  description:
    "Arceo puts a gate in front of every risky action your AI agents take, checks each handoff between agents, and tests the whole workflow before it goes live.",
  alternates: { canonical: "/security" },
};

const STEPS = [
  {
    title: "Know each agent's blast radius",
    body: "Arceo lists every action your agent can take and scores the worst it could do, from 0 to 100.",
    scene: <ScoreScene />,
    ms: 5000,
  },
  {
    title: "Gate the risky actions",
    body: "Block an action, make it wait for a person's OK, or allow it only under a limit, like refunds up to $100.",
    scene: <GateScene />,
    ms: 6000,
  },
  {
    title: "Secure the handoffs",
    body: "When one agent passes work to another, Arceo checks the pair. If one reads customer data and the next emails it out, Arceo flags it.",
    scene: <HandoffScene />,
    ms: 6500,
  },
  {
    title: "Test the whole workflow",
    body: "Run the workflow in a test before it goes live. Arceo shows the risky permissions no agent used, so you can take them away.",
    scene: <TestScene />,
    ms: 6000,
  },
];

const DETAILS = [
  ["Your messages", "Arceo's SDK reports the model, the usage and the tools called. The messages go only to your AI provider."],
  ["History", "Every change is recorded and linked to the one before, so no one can edit the past unnoticed."],
  ["Other companies", "The database limits every query to your company."],
  ["Keys you store", "Each one is encrypted with its own key (AES-256-GCM). A master key outside the database locks those."],
  ["Hosting", "Vercel, with data in Postgres on Neon. Or run Arceo on your own servers from our Docker image."],
  ["Last review", "July 2026. No critical issues. We fixed all four high-severity findings within days."],
] as const;

export default function SecurityPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[20ch] text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">
            Gate every agent. Secure every workflow.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Arceo checks every action and every handoff between agents, and stops the ones that could hurt you.
          </p>
        </section>

        <section className="container-site pb-16 sm:pb-24">
          <Explainer steps={STEPS} label="How Arceo gates agents and secures workflows, in four steps" />
        </section>

        <section aria-labelledby="data" className="border-t bg-white">
          <div className="container-site grid gap-8 py-14 sm:py-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14">
            <h2 id="data" className="text-[22px] font-semibold tracking-[-0.02em] text-ink">How Arceo handles your data</h2>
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
