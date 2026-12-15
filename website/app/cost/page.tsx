import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { BudgetScene, EstimateScene, LiveScene, SandboxScene, SpikeScene } from "@/components/cost/scenes";

/* What Arceo does about AI spend. Sources are listed in components/cost/scenes.tsx. */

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

      </main>
      <Footer />
    </>
  );
}
