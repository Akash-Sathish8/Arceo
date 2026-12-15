import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import Needs from "@/components/Needs";
import { BudgetScene, EstimateScene, LiveScene, SandboxScene, SpikeScene } from "@/components/cost/scenes";

/* What Arceo does about AI spend. Sources are listed in components/cost/scenes.tsx. */

export const metadata: Metadata = {
  title: "Cost",
  description:
    "Arceo forecasts what each AI agent will cost a month, sharpens the number as the agent runs, and warns you before it passes your budget.",
  alternates: { canonical: "/cost" },
};

const STEPS = [
  {
    title: "A first estimate before launch",
    body: "Add an agent and Arceo prices it from its model and tools. The range is wide because nothing has run yet.",
    scene: <EstimateScene />,
    ms: 4500,
  },
  {
    title: "Test runs narrow it",
    body: "Run the agent through test cases in Arceo. The forecast now uses how many steps it takes and how long its replies are.",
    scene: <SandboxScene />,
    ms: 5000,
  },
  {
    title: "Real use sets the number",
    body: "After 50 calls over 3 days, Arceo forecasts from real use, within 15%. You see what each part costs.",
    scene: <LiveScene />,
    ms: 6000,
  },
  {
    title: "Set a budget for each agent",
    body: "Arceo alerts you in Slack at 80% of it, or wherever you choose. If calls go through Arceo, it refuses the one that would pass the budget before you pay for it.",
    scene: <BudgetScene />,
    ms: 6500,
  },
  {
    title: "Spike alerts say why",
    body: "If an agent spends 3 times its usual daily amount, Arceo tells you what changed: more calls, bigger calls or a new model.",
    scene: <SpikeScene />,
    ms: 6000,
  },
];

const NEEDS = [
  "Your agent added to Arceo. That gives you the first estimate.",
  "One line in your Python code, so Arceo sees real use.",
  "Your AI calls sent through Arceo, if you want it to stop spending at the budget.",
];

export default function CostPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[20ch] text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">
            Know what an agent will cost before it goes live.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Arceo forecasts each agent&apos;s monthly bill, sharpens the number as the agent runs, and warns you before
            it passes your budget.
          </p>
          <Needs items={NEEDS} />
        </section>

        <section className="container-site pb-16 sm:pb-24">
          <Explainer steps={STEPS} label="How Arceo forecasts and controls agent spend, in five steps" />
        </section>

      </main>
      <Footer />
    </>
  );
}
