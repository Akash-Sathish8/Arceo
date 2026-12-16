/* Step 3's picture: the comment the action posts on a pull request, cut to what
   a reader takes from it (verdict, summary, the chain that failed it). The full
   comment, from render_markdown() in .github/actions/scan/run.py, also has a
   per-label breakdown and a table; the chain wording is backend/authority/
   chain_detector.py ("pii-exfil"). GitHub shows the author as github-actions,
   since the comment is posted with the workflow's own token. The agent and its
   score match the homepage's Acme Support Copilot (lib/demo.ts). */

export default function PrComment() {
  return (
    <figure className="overflow-hidden rounded-lg border bg-white">
      <figcaption className="flex h-10 items-center gap-1.5 border-b px-4 text-[12.5px] text-ink-3">
        <span className="font-medium text-ink-2">github-actions</span> commented
      </figcaption>
      <div className="px-4 py-4 sm:px-5">
        <p className="text-[15px] font-semibold text-ink">
          Arceo Agent Security Scan: <span className="text-critical">Fail</span>
        </p>
        <p className="mt-1 text-[13.5px] text-ink-3">1 agent · blast radius 62 / 100 · 1 critical chain</p>
        <div className="mt-4 border-t pt-4">
          <p className="truncate font-mono text-[12.5px] text-ink-3">agents/support_copilot.py</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">
            <span className="font-semibold text-ink">PII Exfiltration.</span> Reads personal data then sends it
            outside your org, so that data could leak.
          </p>
        </div>
      </div>
    </figure>
  );
}
