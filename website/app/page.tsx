import Link from "next/link";
import { Button } from "@/components/ui/button";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ProductWindow from "@/components/product/ProductWindow";
import GitHubMark from "@/components/github-action/GitHubMark";
import PromptsSection from "@/components/landing/PromptsSection";
import SecuritySection from "@/components/landing/SecuritySection";
import CostSection from "@/components/landing/CostSection";
import { APP_URL } from "@/lib/site";

/* The whole site on one page (2026-12-16; /prompts, /security and /cost now
   redirect to their section here). The hero: a headline and the product
   itself in a window with three tabs. Then a section per area, each with its
   own walk-through, in the top bar's order. Then a short close. */

export default function Home() {
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <Navbar />
      <main id="main">
        <section className="container-site pt-14 pb-16 sm:pt-20 sm:pb-24">
          <h1 className="text-balance text-[38px] min-[360px]:text-[44px] font-semibold leading-[1.02] tracking-[-0.04em] text-ink sm:text-[64px] lg:text-[84px]">
            Safety. Efficiency. Cost. <span className="text-ink-4">For every agent.</span>
          </h1>
          <div className="mt-6 flex flex-col gap-8 lg:mt-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex shrink-0 flex-wrap gap-3">
              <Button asChild className="h-11 px-5 text-[15px]">
                <Link href="/book-demo">Book a demo</Link>
              </Button>
              <Button asChild variant="outline" className="h-11 bg-white px-5 text-[15px]">
                <Link href="/github-action">
                  <GitHubMark className="size-4" /> Try our free GitHub Action
                </Link>
              </Button>
              {APP_URL && (
                <Button asChild variant="ghost" className="h-11 px-4 text-[15px] font-normal text-ink-2">
                  <a href={`${APP_URL}/login`}>Sign in</a>
                </Button>
              )}
            </div>
          </div>

          <div className="mt-14 sm:mt-16">
            <ProductWindow />
          </div>
        </section>

        <PromptsSection />
        <SecuritySection />
        <CostSection />

        <section className="border-t bg-white">
          <div className="container-site flex flex-col gap-8 py-14 sm:py-16 md:flex-row md:items-end md:justify-between">
            <div className="max-w-[620px]">
              <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[32px]">
                See it on your own prompts and agents.
              </h2>
            </div>
            <Button asChild className="h-11 w-fit px-5 text-[15px]">
              <Link href="/book-demo">Book a demo</Link>
            </Button>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
