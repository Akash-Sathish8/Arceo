import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { BudgetScene, EstimateScene, LiveScene, SandboxScene, SpikeScene } from "@/components/cost/scenes";
import { Button } from "@/components/ui/button";

/* What Arceo does about AI spend. Sources are listed in components/cost/scenes.tsx;
   the CFO PDF and CSV exports are on the Spend page (frontend CostPortfolio.tsx),
   and library prompts show a per-model cost each time (/api/public/prompts/score). */

export const metadata: Metadata = {
  title: "Cost",
  description:
    "Arceo forecasts what each AI agent will cost a month, tightens the forecast as real usage comes in, and warns you before spending gets away from you.",
  alternates: { canonical: "/cost" },
};

const STEPS = [
  {
    title: "A first estimate, before launch",
    body: "Connect an agent and Arceo prices it from its model and tools. The range is wide because nothing has run yet.",
    scene: <EstimateScene />,
    ms: 4500,
  },
  {
    title: "Test runs narrow it",
    body: "Run the agent through test scenarios in the sandbox. The forecast now uses how it really behaves: how many steps it takes and how long its replies run.",
    scene: <SandboxScene />,
    ms: 5000,
  },
  {
    title: "Real use pins it down",
    body: "Once the agent is live and has made 50 calls over at least 3 days, the forecast comes from its real usage and lands within 15%. You see what each part costs.",
    scene: <LiveScene />,
    ms: 6000,
  },
  {
    title: "A budget it can't quietly pass",
    body: "Set a monthly budget per agent. You get a Slack alert at 80%, or wherever you set it. If the agent's calls go through Arceo, the one that would pass the budget is turned away before it's paid for.",
    scene: <BudgetScene />,
    ms: 6500,
  },
  {
    title: "Spikes come with a reason",
    body: "If an agent spends 3 times its usual daily amount, Arceo tells you, and says what changed: more calls, bigger calls, or a new model.",
    scene: <SpikeScene />,
    ms: 6000,
  },
];

export default function CostPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[18ch] text-balance text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink sm:text-[56px]">
            Know what an agent will cost before it goes live.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Arceo gives every agent a monthly forecast, sharpens it as the agent runs, and warns you before spending gets
            away from you.
          </p>
        </section>

        <section className="container-site pb-16 sm:pb-24">
          <Explainer steps={STEPS} label="How Arceo forecasts and controls agent spend, in five steps" />
        </section>

        <section aria-labelledby="also" className="border-t bg-white">
          <div className="container-site grid gap-8 py-14 sm:py-16 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:gap-14">
            <h2 id="also" className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Also worth knowing</h2>
            <dl className="divide-y border-y">
              <div className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[14px] font-semibold text-ink">For finance</dt>
                <dd className="text-[15px] leading-relaxed text-ink-2">
                  Export any forecast as a PDF written for your CFO, or as a CSV for your own spreadsheets.
                </dd>
              </div>
              <div className="grid gap-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[14px] font-semibold text-ink">Prompts</dt>
                <dd className="text-[15px] leading-relaxed text-ink-2">
                  Every prompt in the{" "}
                  <Link href="/prompts" className="text-ink underline decoration-ink-4 underline-offset-4 hover:decoration-ink">
                    library
                  </Link>{" "}
                  shows what it costs each time on different AI models.
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="container-site flex flex-col gap-5 py-14 sm:flex-row sm:items-center sm:justify-between sm:py-16">
          <p className="max-w-[560px] text-[18px] leading-relaxed text-ink">
            We can forecast one of your own agents on a call.
          </p>
          <Button asChild className="h-11 w-fit px-5 text-[15px]">
            <Link href="/book-demo">Book a demo</Link>
          </Button>
        </section>
      </main>
      <Footer />
    </>
  );
}
