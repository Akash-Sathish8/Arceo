import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

/* Every outside company that processes customer data for Arceo Prompts.
   Update this list (and the date) before adding a provider. */

export const metadata: Metadata = {
  title: "Subprocessors",
  description: "The companies that process data for Arceo, what for, and where.",
  alternates: { canonical: "/subprocessors" },
};

const UPDATED = "December 15, 2026";

const ROWS: { name: string; what: string; data: string; where: string }[] = [
  { name: "Vercel", what: "Hosting for the app, API and website", data: "All app traffic", where: "US (East)" },
  { name: "Neon", what: "Database (Postgres)", data: "Accounts, prompts, team settings", where: "US (East, AWS)" },
  { name: "Upstash", what: "Rate limits and short-lived counters", data: "IP addresses, hashed keys", where: "US (East, AWS)" },
  { name: "Anthropic", what: "AI check and Compare", data: "Prompt text you choose to check or compare", where: "US" },
  { name: "Resend", what: "Email: invites and password resets", data: "Email addresses, the email itself", where: "US" },
];

export default function SubprocessorsPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-8 sm:pt-20">
          <h1 className="text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">Subprocessors</h1>
          <p className="mt-5 max-w-[560px] text-[17px] leading-relaxed text-ink-2">
            Companies that process data for Arceo. Updated {UPDATED}.
          </p>
        </section>
        <section className="container-site pb-16 sm:pb-24">
          <ul className="space-y-3 sm:hidden">
            {ROWS.map((r) => (
              <li key={r.name} className="rounded-lg border bg-white p-4 text-[15px]">
                <div className="font-medium text-ink">{r.name}</div>
                <div className="mt-1 text-ink-2">{r.what}</div>
                <div className="mt-2 text-[13px] text-ink-3">{r.data} · {r.where}</div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-lg border bg-white sm:block">
            <table className="w-full min-w-[640px] text-left text-[15px]">
              <thead className="border-b text-[13px] text-ink-3">
                <tr><th className="px-4 py-3 font-medium">Company</th><th className="px-4 py-3 font-medium">What for</th><th className="px-4 py-3 font-medium">Data</th><th className="px-4 py-3 font-medium">Where</th></tr>
              </thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.name} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium text-ink">{r.name}</td>
                    <td className="px-4 py-3 text-ink-2">{r.what}</td>
                    <td className="px-4 py-3 text-ink-2">{r.data}</td>
                    <td className="px-4 py-3 text-ink-2">{r.where}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-6 max-w-[640px] text-[15px] leading-relaxed text-ink-2">
            If your company adds its own OpenAI or Anthropic key, those calls go to your own account with that provider.{" "}
            <Link href="/trust" className="underline underline-offset-2">How we protect your data</Link>.
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
