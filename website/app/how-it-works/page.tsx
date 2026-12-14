import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Machine from "@/components/machine/Machine";
import { Button } from "@/components/ui/button";
import { STATIONS } from "@/components/machine/data";

/* How the app works, as a model you can turn and poke. The same words are
   written out underneath for anyone who can't or won't use the model. */

export const metadata: Metadata = {
  title: "How it works",
  description:
    "A working 3D model of Arceo: how an agent is connected, labelled, scored and tested before launch, how every action is checked in production, and how prompts are checked before you send them.",
  alternates: { canonical: "/how-it-works" },
};

const LANES = ["Before launch", "In production", "Prompts"] as const;

export default function HowItWorksPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-10 sm:pt-20 sm:pb-12">
          <h1 className="max-w-[18ch] text-balance text-[40px] font-semibold leading-[1.03] tracking-[-0.035em] text-ink sm:text-[60px]">
            The whole of Arceo, on one table.
          </h1>
          <p className="mt-5 max-w-[620px] text-[17px] leading-relaxed text-ink-2">
            Follow one support agent from the moment it is connected to the moment it tries to refund a customer. Send
            your own actions through the runtime check and watch where they end up.
          </p>
        </section>

        <section className="container-site pb-16 sm:pb-24" aria-label="Interactive model of the Arceo app">
          <Machine />
        </section>

        <section aria-labelledby="written" className="border-t bg-white">
          <div className="container-site py-14 sm:py-20">
            <h2 id="written" className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-[34px]">
              The same thing, written out
            </h2>
            <div className="mt-10 flex flex-col gap-14">
              {LANES.map((lane) => (
                <div key={lane} className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
                  <h3 className="text-[15px] font-semibold text-ink-3">{lane}</h3>
                  <ol className="flex flex-col divide-y border-y">
                    {STATIONS.filter((s) => s.lane === lane).map((s) => (
                      <li key={s.id} className="grid gap-2 py-5 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-8">
                        <div className="text-[16px] font-semibold text-ink">{s.name}</div>
                        <div>
                          <p className="text-[15px] leading-relaxed text-ink-2">{s.body}</p>
                          <p className="mt-2 text-[13.5px] leading-relaxed text-ink-3">{s.facts.join(". ")}.</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="container-site flex flex-col gap-5 py-14 sm:flex-row sm:items-center sm:justify-between sm:py-16">
          <p className="max-w-[560px] text-[18px] leading-relaxed text-ink">
            We can run one of your own agents through it on a call.
          </p>
          <Button asChild className="h-11 w-fit px-5 text-[15px]">
            <Link href="/book-demo">Book a demo</Link>
          </Button>
        </section>
      </main>
      <Footer />
    </>
  );
}
