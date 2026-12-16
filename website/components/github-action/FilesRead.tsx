/* Step 2's picture: a pull request's changed files, and which of them the action
   sends. run.py keeps a changed file only if it has a scanned extension and
   mentions an AI SDK (LLM_INDICATORS: anthropic, openai, langchain, @tool, mcp,
   ...); everything else stays in GitHub. One file is read here, matching the
   "Files scanned: 1" in PrComment. */

const FILES: { path: string; read: boolean; why: string }[] = [
  { path: "agents/support_copilot.py", read: true, why: "uses anthropic" },
  { path: "web/src/Checkout.tsx", read: false, why: "no AI SDK" },
  { path: "api/refunds.py", read: false, why: "no AI SDK" },
  { path: "README.md", read: false, why: "not code" },
];

export default function FilesRead() {
  return (
    <div className="overflow-hidden rounded-lg border bg-white">
      <div className="flex h-10 items-center justify-between border-b bg-page px-4 text-[12.5px] text-ink-3">
        <span>Files changed</span>
        <span className="tabular-nums">{FILES.length}</span>
      </div>
      <ul className="divide-y">
        {FILES.map((f) => (
          <li key={f.path} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <span className="min-w-0">
              <span className={`block truncate font-mono text-[13px] ${f.read ? "text-ink" : "text-ink-3"}`}>{f.path}</span>
              <span className="block text-[12px] text-ink-4">{f.why}</span>
            </span>
            <span
              className={`inline-flex h-6 shrink-0 items-center rounded-md border px-2 text-[12px] font-medium ${
                f.read ? "border-ink bg-ink text-white" : "bg-page text-ink-3"
              }`}
            >
              {f.read ? "Sent to Arceo" : "Stays in GitHub"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
