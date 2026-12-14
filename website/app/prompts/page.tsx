import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Explainer from "@/components/explainer/Explainer";
import { CheckScene, FillScene, PickScene, SendScene } from "@/components/prompts/scenes";
import { Button } from "@/components/ui/button";
import { APP_URL, fetchLibrary } from "@/lib/prompts";
import { PROMPT_COUNT } from "@/lib/demo";

/* Arceo Prompts, for people who use AI at work and don't build software.
   The page is one animated walk-through of using a prompt, then a few real
   ones from the library. The app's send list (frontend/src/lib/agentTargets.ts)
   has 47 apps. */

export const metadata: Metadata = {
  title: "Prompts",
  description: `${PROMPT_COUNT} ready-made AI prompts for everyday work, checked for problems before you send them to Claude, ChatGPT, Cursor and 44 other AI apps.`,
  alternates: { canonical: "/prompts" },
};

const START_HREF = APP_URL ? `${APP_URL}/login?for=prompts` : "/book-demo";

const STEPS = [
  {
    title: "Pick a prompt for the job",
    body: `There are ${PROMPT_COUNT}, sorted by the kind of work: answering customers, summarizing, planning, writing.`,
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

export default async function PromptsPage() {
  // Two from each kind of work, so the list shows the range.
  const seen = new Map<string, number>();
  const sample = (await fetchLibrary())
    .filter((p) => {
      const k = p.use_case ?? "";
      seen.set(k, (seen.get(k) ?? 0) + 1);
      return (seen.get(k) ?? 0) <= 2;
    })
    .slice(0, 8);

  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[18ch] text-balance text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink sm:text-[56px]">
            {PROMPT_COUNT} prompts for everyday work, checked before you send them.
          </h1>
          <p className="mt-5 max-w-[540px] text-[17px] leading-relaxed text-ink-2">
            Four steps, from finding the right prompt to sending it. Free while in beta.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild className="h-11 px-5 text-[15px]"><a href={START_HREF}>Open the library</a></Button>
            <Button asChild variant="outline" className="h-11 bg-white px-5 text-[15px]"><Link href="/book-demo">Book a demo</Link></Button>
          </div>
        </section>

        <section className="container-site pb-16 sm:pb-24">
          <Explainer steps={STEPS} label="How a library prompt works, in four steps" />
        </section>

        {sample.length > 0 && (
          <section aria-labelledby="library" className="border-t bg-white">
            <div className="container-site py-14 sm:py-20">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <h2 id="library" className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
                  A few to start with
                </h2>
                <a href={START_HREF} className="text-[15px] font-medium text-ink underline decoration-ink-4 underline-offset-4 hover:decoration-ink">
                  See all {PROMPT_COUNT}
                </a>
              </div>
              <ul className="mt-8 grid border-t sm:grid-cols-2 sm:gap-x-10">
                {sample.map((p) => (
                  <li key={p.id} className="border-b">
                    <Link href={`/p/${encodeURIComponent(p.id)}`} className="flex items-baseline justify-between gap-4 py-3.5 hover:underline hover:decoration-ink-4 hover:underline-offset-4">
                      <span className="text-[16px] text-ink">{p.title}</span>
                      <span className="shrink-0 text-[13px] text-ink-4">{p.use_case}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </main>
      <Footer />
    </>
  );
}
