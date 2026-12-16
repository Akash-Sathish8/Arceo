import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { GateScene, HandoffScene, ScoreScene, TestScene } from "@/components/security/scenes";

/* Security = gating agents and securing workflows: each agent's blast radius,
   gates on its risky actions, checks on the handoffs between agents, and a
   test run of the whole workflow (sources in components/security/scenes.tsx). */

export const metadata: Metadata = {
  title: "Security",
  description:
    "Arceo puts a gate in front of every risky action your AI agents take, checks each handoff between agents, and tests the whole workflow before it goes live.",
  alternates: { canonical: "/security" },
};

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
            Arceo stops risky actions before your agents take them.
          </p>
        </section>

        <section className="container-site pb-16 sm:pb-24">
          <Explainer steps={STEPS} label="How Arceo gates agents and secures workflows, in four steps" />
        </section>
      </main>
      <Footer />
    </>
  );
}
