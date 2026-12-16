/* Step 2's picture: a pull request's changed files, and which of them the action
   sends. run.py keeps a changed file only if it has a scanned extension and
   mentions an AI SDK (LLM_INDICATORS: anthropic, openai, langchain, @tool, mcp,
   ...); everything else stays in GitHub. One file is read here, matching the
   one agent in PrComment. */

const FILES: { path: string; read: boolean }[] = [
  { path: "agents/support_copilot.py", read: true },
  { path: "web/src/Checkout.tsx", read: false },
  { path: "api/refunds.py", read: false },
  { path: "README.md", read: false },
];

export default function FilesRead() {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border bg-white">
      {FILES.map((f) => (
        <li key={f.path} className="flex items-center justify-between gap-4 px-4 py-3">
          <span className={`min-w-0 truncate font-mono text-[13px] ${f.read ? "text-ink" : "text-ink-3"}`}>{f.path}</span>
          <span className={`shrink-0 text-[13px] ${f.read ? "font-medium text-ink" : "text-ink-4"}`}>
            {f.read ? "Read by Arceo" : "Stays in GitHub"}
          </span>
        </li>
      ))}
    </ul>
  );
}
