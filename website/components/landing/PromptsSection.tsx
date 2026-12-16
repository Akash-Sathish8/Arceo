import Explainer from "@/components/explainer/Explainer";
import { CheckScene, FillScene, PickScene, SendScene } from "@/components/prompts/scenes";
import { Button } from "@/components/ui/button";
import { APP_URL } from "@/lib/site";
import Section from "./Section";

/* Arceo Prompts, for people who use AI at work and don't build software.
   One animated walk-through of using a prompt. Every team starts with an
   empty library and fills it with its own prompts (2026-12-14: no starter
   set), so nothing here promises ready-made ones. The app's send list
   (frontend/src/lib/agentTargets.ts) has 47 apps. Was /prompts until
   2026-12-16, which now redirects here. */

const START_HREF = APP_URL ? `${APP_URL}/login?for=prompts` : "/book-demo";

const STEPS = [
  {
    title: "Pick a prompt",
    body: "Find the most optimal agent instructions.",
    scene: <PickScene />,
    ms: 4500,
  },
  {
    title: "Give it your context",
    body: "Add the details only you know.",
    scene: <FillScene />,
    ms: 4500,
  },
  {
    title: "Arceo checks it",
    body: "Arceo tells you the prompt's security and cost.",
    scene: <CheckScene />,
    ms: 5500,
  },
  {
    title: "Send it",
    body: "Pick your preferred agent, Arceo does the rest.",
    scene: <SendScene />,
    ms: 5500,
  },
];

export default function PromptsSection() {
  return (
    <Section
      id="prompts"
      label="Prompts"
      title="Give every agent better instructions."
      body="Arceo checks each prompt and sends it to the agent you pick."
      actions={
        <Button asChild className="h-11 px-5 text-[15px]">
          <a href={START_HREF}>Start your library</a>
        </Button>
      }
    >
      <Explainer steps={STEPS} label="How a prompt works, in four steps" />
    </Section>
  );
}
