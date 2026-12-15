import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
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
    body: "Get a cost estimate before launch.",
    scene: <EstimateScene />,
    ms: 4500,
  },
  {
    title: "Test runs narrow it",
    body: "Test runs tighten the range.",
    scene: <SandboxScene />,
    ms: 5000,
  },
  {
    title: "Real use sets the number",
    body: "Real use gets it within 15%.",
    scene: <LiveScene />,
    ms: 6000,
  },
  {
    title: "Set a budget for each agent",
    body: "Get alerted at 80%. Arceo can stop it at 100%.",
    scene: <BudgetScene />,
    ms: 6500,
  },
  {
    title: "Spike alerts say why",
    body: "Arceo tells you when spend jumps, and why.",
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
          <h1 className="max-w-[20ch] text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">
            Know what an agent will cost before it goes live.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Arceo forecasts each agent&apos;s bill and warns you before it passes your budget.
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
