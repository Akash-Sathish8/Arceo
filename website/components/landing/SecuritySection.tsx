import Explainer from "@/components/explainer/Explainer";
import { GateScene, HandoffScene, ScoreScene, TestScene } from "@/components/security/scenes";
import Section from "./Section";

/* Security = gating agents and securing workflows: each agent's blast radius,
   gates on its risky actions, checks on the handoffs between agents, and a
   test run of the whole workflow (sources in components/security/scenes.tsx).
   Was /security until 2026-12-16, which now redirects here. */

const STEPS = [
  {
    title: "Know each agent's blast radius",
    body: "See the worst each agent could do.",
    scene: <ScoreScene />,
    ms: 5000,
  },
  {
    title: "Gate the risky actions",
    body: "Block or approve any risky action.",
    scene: <GateScene />,
    ms: 6000,
  },
  {
    title: "Secure the handoffs",
    body: "Arceo checks what passes between agents.",
    scene: <HandoffScene />,
    ms: 6500,
  },
  {
    title: "Test the whole workflow",
    body: "Remove the permissions no agent needs.",
    scene: <TestScene />,
    ms: 6000,
  },
];

export default function SecuritySection() {
  return (
    <Section
      id="security"
      label="Security"
      title="Gate every agent. Secure every workflow."
      body="Arceo stops risky actions before your agents take them."
    >
      <Explainer steps={STEPS} label="How Arceo gates agents and secures workflows, in four steps" />
    </Section>
  );
}
