import Explainer from "@/components/explainer/Explainer";
import { BudgetScene, EstimateScene, LiveScene, SandboxScene, SpikeScene } from "@/components/cost/scenes";
import Section from "./Section";

/* What Arceo does about AI spend. Sources are listed in
   components/cost/scenes.tsx. Was /cost until 2026-12-16, which now
   redirects here. */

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

export default function CostSection() {
  return (
    <Section
      id="cost"
      label="Cost"
      title="Know what an agent will cost before it goes live."
      body="Arceo forecasts each agent's bill and warns you before it passes your budget."
    >
      <Explainer steps={STEPS} label="How Arceo forecasts and controls agent spend, in five steps" />
    </Section>
  );
}
