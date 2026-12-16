import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CodeBlock from "@/components/github-action/CodeBlock";
import PrComment from "@/components/github-action/PrComment";
import GitHubMark from "@/components/github-action/GitHubMark";
import FilesRead from "@/components/github-action/FilesRead";
import { Button } from "@/components/ui/button";
import { ACTION_SOURCE_URL, OPTIONS_YAML, WORKFLOW_PATH, WORKFLOW_YAML } from "@/lib/githubAction";
import { APP_URL } from "@/lib/site";

// "Install it" opens the app's walkthrough, which asks the visitor to sign up
// or sign in first (frontend ProtectedRoute -> /login?for=github-action). With
// no app configured (a local build) it falls back to the steps on this page.
const INSTALL_HREF = APP_URL ? `${APP_URL}/github-action` : "#install";

/* The free GitHub Action: what it does and how to install it. Keep every claim
   true to the code:
   - auth, caps and what is stored: backend/main.py (_free_scan_caller, scan_files)
     and backend/github_oidc.py. A scan saves neither the files nor the report.
   - verdicts: scan_files. FAIL only on a critical chain, code execution, or more
     than 25% unreadable; a high score alone only warns, from threshold - 20.
   - client behaviour (forks, daily limit, inputs): .github/actions/scan/run.py
     and action.yml. */

export const metadata: Metadata = {
  title: "Free GitHub Action",
  description:
    "Arceo checks every AI agent in every pull request: its blast radius and any dangerous chains of actions. Free, with no account and no API key.",
  alternates: { canonical: "/github-action" },
};

const STEPS = [
  {
    title: "Add one file",
    body: (
      <>
        Save this as <code className="font-mono text-[14px]">{WORKFLOW_PATH}</code>. No secrets to set up.
      </>
    ),
    content: <CodeBlock code={WORKFLOW_YAML} filename={WORKFLOW_PATH} />,
  },
  {
    title: "Open a pull request",
    body: "Arceo reads the changed files that use an AI SDK and finds each agent's tools. The rest stay in GitHub.",
    content: <FilesRead />,
  },
  {
    title: "Read the report",
    body: "Arceo comments with each agent's blast radius and any dangerous chains.",
    content: <PrComment />,
  },
];

const VERDICTS = [
  {
    name: "Fail",
    dot: "bg-critical",
    body: "A critical chain, like reading customer data and then sending it out. Code that can run any command. Or a quarter of it Arceo can't read.",
  },
  {
    name: "Warn",
    dot: "bg-amber-500",
    body: "A powerful agent Arceo fully understands. Flagged for review, not blocked.",
  },
  {
    name: "Pass",
    dot: "bg-safe",
    body: "Nothing risky found in the agents that changed.",
  },
];

const OPTIONS: { name: string; def: string; body: string }[] = [
  { name: "threshold", def: "60", body: "Blast radius to flag. Warnings start 20 points below it." },
  { name: "comment-mode", def: "pr-comment", body: "Set none to skip the comment. The report still goes in the run summary." },
  { name: "paths", def: ".py,.ts,.tsx,.js,.jsx,.mjs", body: "File types to read." },
  { name: "max-files", def: "25", body: "Most files read per run. The free scan reads up to 25." },
  { name: "api-key", def: "none", body: "Only for an Arceo workspace or a self-hosted server." },
  { name: "api-url", def: "hosted Arceo", body: "Only for a self-hosted server." },
];

const FAQ: { title: string; body: React.ReactNode }[] = [
  {
    title: "What leaves GitHub",
    body: "Only changed files that use an AI SDK, up to 25 a run. Claude (Anthropic's API) reads them to find the agent's tools. Arceo doesn't save your files or the report.",
  },
  {
    title: "Why id-token: write",
    body: "It lets GitHub vouch for which repo is asking. That's why there's no API key. Arceo only accepts tokens GitHub signed for Arceo.",
  },
  {
    title: "Free, with a daily limit",
    body: "Each GitHub account gets a set number of free scans a day. Past it, the check says the scan didn't run. Your build isn't broken.",
  },
  {
    title: "Pull requests from forks",
    body: "GitHub doesn't give fork pull requests an identity token, so the scan skips them and says so.",
  },
  {
    title: "Private repos",
    body: "Work the same way.",
  },
  {
    title: "Your own Arceo server",
    body: "Add api-key and api-url and the action talks to your server instead.",
  },
];

export default function GitHubActionPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="container-site pt-14 pb-12 sm:pt-20 sm:pb-16">
          <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">
            <GitHubMark className="size-3.5" /> GitHub Action
          </p>
          <h1 className="mt-3 max-w-[20ch] text-balance text-[36px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink sm:text-[48px]">
            Check every AI agent in every pull request.
          </h1>
          <p className="mt-5 max-w-[560px] text-[17px] leading-relaxed text-ink-2">
            Free. No account and no API key. Add one file and Arceo reviews each change to your agents before it merges.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild className="h-11 px-5 text-[15px]">
              <a href={INSTALL_HREF}>Install it</a>
            </Button>
            <Button asChild variant="outline" className="h-11 bg-white px-5 text-[15px]">
              <a href={ACTION_SOURCE_URL} target="_blank" rel="noopener noreferrer">
                <GitHubMark className="size-4" /> See the source
              </a>
            </Button>
          </div>
        </section>

        <section id="install" aria-labelledby="install-title" className="scroll-mt-16 border-t">
          <div className="container-site pt-14 pb-16 sm:pt-20 sm:pb-24">
            <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Install</p>
            <h2 id="install-title" className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
              Three steps.
            </h2>
            <ol className="mt-10 space-y-12 sm:mt-12">
              {STEPS.map((s, i) => (
                <li key={s.title} className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
                  <div className="flex gap-4">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-ink text-[13px] font-semibold text-white tabular-nums">
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="text-[20px] font-semibold tracking-[-0.01em] text-ink">{s.title}</h3>
                      <p className="mt-1.5 max-w-[420px] text-[15px] leading-relaxed text-ink-2">{s.body}</p>
                    </div>
                  </div>
                  {s.content && <div className="min-w-0">{s.content}</div>}
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="verdicts-title" className="border-t bg-white">
          <div className="container-site py-14 sm:py-20">
            <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Verdicts</p>
            <h2 id="verdicts-title" className="mt-3 max-w-[24ch] text-balance text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
              It blocks what it can&apos;t vouch for.
            </h2>
            <div className="mt-10 grid gap-x-12 gap-y-8 md:grid-cols-3">
              {VERDICTS.map((v) => (
                <div key={v.name}>
                  <p className="flex items-center gap-2.5 text-[17px] font-semibold text-ink">
                    <span aria-hidden className={`size-2 rounded-full ${v.dot}`} />
                    {v.name}
                  </p>
                  <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{v.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="options-title" className="border-t">
          <div className="container-site grid gap-10 py-14 sm:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Options</p>
              <h2 id="options-title" className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
                None needed.
              </h2>
              <p className="mt-4 max-w-[420px] text-[15px] leading-relaxed text-ink-2">
                The defaults work. To change one, add a <code className="font-mono text-[14px]">with:</code> block.
              </p>
              <CodeBlock code={OPTIONS_YAML} filename={WORKFLOW_PATH} className="mt-6" />
            </div>
            <dl className="min-w-0 divide-y border-y">
              {OPTIONS.map((o) => (
                <div key={o.name} className="grid gap-1 py-3.5 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-4">
                  <dt>
                    <code className="font-mono text-[13.5px] font-medium text-ink">{o.name}</code>
                    <span className="mt-0.5 block break-all font-mono text-[12px] text-ink-3">{o.def}</span>
                  </dt>
                  <dd className="text-[14.5px] leading-relaxed text-ink-2">{o.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section aria-labelledby="faq-title" className="border-t">
          <div className="container-site py-14 sm:py-20">
            <h2 id="faq-title" className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[36px]">
              Good to know
            </h2>
            <div className="mt-10 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {FAQ.map((f) => (
                <div key={f.title}>
                  <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-ink">{f.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t bg-white">
          <div className="container-site flex flex-col gap-8 py-14 sm:py-16 md:flex-row md:items-end md:justify-between">
            <h2 className="max-w-[620px] text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[32px]">
              See it across every agent you run.
            </h2>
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
