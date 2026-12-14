"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/* The exact body sdk/arceo/_capture.py report_llm_call() posts for one call,
   with capture_prompts off (the default) and on. Field names and shapes are the
   SDK's: messages become roles only, tools become names only, and "system" is
   an empty string unless capture_prompts=True. */

const SYSTEM = "You are Acme's support assistant. Be brief and kind.";

function payload(capture: boolean) {
  return [
    ["provider", '"anthropic"'],
    ["model", '"claude-sonnet-4-6"'],
    ["system", capture ? JSON.stringify(SYSTEM) : '""'],
    ["messages", '[{"role": "user"}, {"role": "assistant"},\n               {"role": "user"}]'],
    ["tools", '[{"name": "get_ticket"}, {"name": "send_email"}]'],
    ["max_tokens", "1024"],
    ["temperature", "null"],
    ["latency_ms", "2318"],
    ["response", '{\n    "usage": {"input_tokens": 1874, "output_tokens": 212},\n    "id": "msg_01K…",\n    "model": "claude-sonnet-4-6"\n  }'],
  ] as const;
}

export default function SdkPayload() {
  const [capture, setCapture] = useState(false);
  const rows = payload(capture);
  return (
    <div className="overflow-hidden rounded-lg border bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="font-mono text-[12.5px] text-ink-2">POST /api/agent/acme-support-copilot/llm-call</div>
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
          <span className="font-mono text-[12.5px]">capture_prompts</span>
          <button
            role="switch"
            aria-checked={capture}
            onClick={() => setCapture((c) => !c)}
            className={cn("relative h-5 w-9 rounded-full border transition-colors", capture ? "border-ink bg-ink" : "bg-line-soft")}
          >
            <span className={cn("absolute top-0.5 size-3.5 rounded-full bg-white shadow-xs transition-[left]", capture ? "left-[18px]" : "left-0.5 border")} />
          </button>
        </label>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-[1.75] text-ink-2">
        {"{\n"}
        {rows.map(([k, v], i) => (
          <span key={k} className={cn("block", k === "system" && capture && "-mx-4 bg-caution-bg px-4 text-caution")}>
            {"  "}<span className="text-ink">&quot;{k}&quot;</span>: {v}{i < rows.length - 1 ? "," : ""}
          </span>
        ))}
        {"}"}
      </pre>
      <div className="border-t px-4 py-3 text-[13.5px] leading-relaxed text-ink-3">
        {capture
          ? "With capture_prompts on, your system prompt comes along. The conversation and the reply still don't."
          : "The words of the conversation never leave your server. Arceo gets roles, tool names and token counts, which is all a forecast needs."}
      </div>
    </div>
  );
}
