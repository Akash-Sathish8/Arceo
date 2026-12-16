"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/* A file the visitor copies into their repo: its path in a header bar, a copy
   button, and the text. */

export default function CodeBlock({ code, filename, className }: { code: string; filename?: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (insecure context, permissions): the text is still selectable.
    }
  }

  return (
    <div className={cn("overflow-hidden rounded-lg border bg-white", className)}>
      <div className="flex h-10 items-center justify-between gap-3 border-b bg-page pr-1.5 pl-4">
        <span className="truncate font-mono text-[12.5px] text-ink-3">{filename ?? "yaml"}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink-2 transition-colors hover:bg-line-soft hover:text-ink"
        >
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-[1.65] text-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
}
