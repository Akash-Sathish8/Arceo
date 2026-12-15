import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { CheckScene, FillScene, PickScene, SendScene } from "@/components/prompts/scenes";
import { Button } from "@/components/ui/button";
import { APP_URL } from "@/lib/prompts";

/* Arceo Prompts, for people who use AI at work and don't build software.
   The page is one animated walk-through of using a prompt. Every team starts
   with an empty library and fills it with its own prompts (2026-12-14: no
   starter set), so nothing here promises ready-made ones. The app's send list
   (frontend/src/lib/agentTargets.ts) has 47 apps. */

export const metadata: Metadata = {
  title: "Prompts",
  description: "Your team's AI prompts in one place, checked for problems before you send them to Claude, ChatGPT, Cursor and 44 other AI apps.",
  alternates: { canonical: "/prompts" },
};

const START_HREF = APP_URL ? `${APP_URL}/login?for=prompts` : "/book-demo";

const STEPS = [
  {
    title: "Pick a prompt for the job",
    body: "Your team's prompts, sorted by the kind of work: answering customers, summarizing, planning, writing. Saving a new one takes a minute.",
    scene: <PickScene />,
    ms: 4500,
  },
  {
    title: "Add your details",
    body: "Paste in what the prompt needs, like the article. Leave a blank empty and the AI asks you for it.",
    scene: <FillScene />,
    ms: 4500,
  },
  {
    title: "Arceo checks it",
    body: "It looks for problems, like a password pasted in or an instruction that could do harm, and shows what the prompt costs each time on different AI models.",
    scene: <CheckScene />,
    ms: 5500,
  },
  {
    title: "Send it to your AI app",
    body: "Pick Claude, ChatGPT, Cursor or 44 other apps. It opens with your prompt typed in, and you press Enter.",
    scene: <SendScene />,
    ms: 5500,
  },
];

export default function PromptsPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[18ch] text-balance text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink sm:text-[56px]">
            Your team's AI prompts, checked before you send them.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Save the prompts your team asks AI for every week, then send any of them in four steps. Free while in beta.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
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
