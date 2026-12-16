/* What the action posts on a pull request, drawn as GitHub shows it. The text
   follows render_markdown() in .github/actions/scan/run.py and the chain wording
   in backend/authority/chain_detector.py ("pii-exfil"); keep them in step. The
   comment is posted with the workflow's own token, so GitHub shows it as the
   github-actions bot. The agent and its score match the homepage's Acme Support
   Copilot (lib/demo.ts). */

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded-[4px] bg-[#eff1f3] px-1 py-px font-mono text-[12px] text-[#1f2328]">{children}</code>;
}

export default function PrComment() {
  return (
    <figure className="overflow-hidden rounded-lg border border-[#d1d9e0] bg-white text-[#1f2328]">
      <figcaption className="flex items-center gap-2.5 border-b border-[#d1d9e0] bg-[#f6f8fa] px-4 py-2.5 text-[13px]">
        <span aria-hidden className="flex size-5 items-center justify-center rounded-full bg-[#1f2328]">
          <span className="block size-2.5 rounded-[2px] border-[1.5px] border-white" />
        </span>
        <span className="font-semibold">github-actions</span>
        <span className="rounded-full border border-[#d1d9e0] px-1.5 text-[11px] leading-[18px] text-[#59636e]">bot</span>
        <span className="text-[#59636e]">commented</span>
      </figcaption>

      <div className="space-y-3.5 px-4 py-4 text-[13.5px] leading-relaxed sm:px-5">
        <p className="border-b border-[#d1d9e0] pb-2 text-[17px] font-semibold leading-snug">
          Arceo Agent Security Scan <span aria-hidden>·</span> <span aria-hidden>🛑</span> FAIL
        </p>
        <p className="text-[#1f2328]">
          <b>Files scanned:</b> 1 · <b>Agents found:</b> 1 · <b>Max blast radius:</b> 62 / 100 ·{" "}
          <b>Critical chains:</b> 1 · <b>Threshold:</b> 60
        </p>
        <div>
          <p className="font-semibold">Why this failed:</p>
          <ul className="mt-1 list-disc pl-5">
            <li>1 critical action-chain(s) detected: PII Exfiltration</li>
          </ul>
        </div>
        <p className="pt-1 text-[15px] font-semibold">
          <Code>agents/support_copilot.py</Code> <span aria-hidden>·</span> <Code>acme-support-copilot</Code> · score 62 / 100
        </p>
        <p>
          <b>Risk labels:</b> <Code>moves_money</Code>: <b>1</b> · <Code>touches_pii</Code>: <b>2</b> ·{" "}
          <Code>deletes_data</Code>: <b>1</b> · <Code>sends_external</Code>: <b>1</b>
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[440px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="bg-[#f6f8fa]">
                <th className="border border-[#d1d9e0] px-2.5 py-1.5 font-semibold">Severity</th>
                <th className="border border-[#d1d9e0] px-2.5 py-1.5 font-semibold">Chain</th>
                <th className="border border-[#d1d9e0] px-2.5 py-1.5 font-semibold">Why it matters</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-[#d1d9e0] px-2.5 py-1.5 whitespace-nowrap"><span aria-hidden>🛑</span> critical</td>
                <td className="border border-[#d1d9e0] px-2.5 py-1.5 font-semibold">PII Exfiltration</td>
                <td className="border border-[#d1d9e0] px-2.5 py-1.5">
                  Reads personal data then sends it outside your org, so that data could leak
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </figure>
  );
}
