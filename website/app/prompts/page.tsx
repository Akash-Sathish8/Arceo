import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { CheckScene, FillScene, PickScene, SendScene } from "@/components/prompts/scenes";
import { Button } from "@/components/ui/button";
import Needs from "@/components/Needs";
import { APP_URL } from "@/lib/prompts";

/* Arceo Prompts, for people who use AI at work and don't build software.
   The page is one animated walk-through of using a prompt. Every team starts
   with an empty library and fills it with its own prompts (2026-12-14: no
   starter set), so nothing here promises ready-made ones. The app's send list
   (frontend/src/lib/agentTargets.ts) has 47 apps. */

export const metadata: Metadata = {
  title: "Prompts",
  description: "Write a prompt once and your whole team can use it. Arceo checks each prompt for problems and sends it to Claude, ChatGPT, Cursor or 44 other AI apps.",
  alternates: { canonical: "/prompts" },
};

const START_HREF = APP_URL ? `${APP_URL}/login?for=prompts` : "/book-demo";

const STEPS = [
  {
    title: "Pick a prompt",
    body: "Find your team's prompts by the work they do. Adding a new one takes a minute.",
    scene: <PickScene />,
    ms: 4500,
  },
  {
    title: "Fill in the blanks",
    body: "Paste in what the prompt needs, such as an article. Leave a blank empty and the AI will ask you for it.",
    scene: <FillScene />,
    ms: 4500,
  },
  {
    title: "Arceo checks it",
    body: "Arceo warns you if the prompt holds a password or asks the AI to do harm. It also shows what one use costs on each model.",
    scene: <CheckScene />,
    ms: 5500,
  },
  {
    title: "Send it",
    body: "Pick Claude, ChatGPT, Cursor or one of 44 other apps. The app opens with your prompt typed in. You press Enter.",
    scene: <SendScene />,
    ms: 5500,
  },
];

const NEEDS = ["An Arceo account. It's free while in beta.", "Nothing to install."];

export default function PromptsPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[20ch] text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">
            Write a prompt once. Your whole team can use it.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Arceo keeps your team's AI prompts in one place, checks each one for problems, and sends it to the AI app you
            use.
          </p>
          <Needs items={NEEDS} />
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild className="h-11 px-5 text-[15px]"><a href={START_HREF}>Start your library</a></Button>
            <Button asChild variant="outline" className="h-11 bg-white px-5 text-[15px]"><Link href="/book-demo">Book a demo</Link></Button>
          </div>
        </section>

        <section className="container-site pb-16 sm:pb-24">
          <Explainer steps={STEPS} label="How a prompt works, in four steps" />
        </section>

      </main>
      <Footer />
    </>
  );
}
