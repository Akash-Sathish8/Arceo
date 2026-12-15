import { ArrowUp, Check } from "lucide-react";
import { PANEL, a } from "@/components/explainer/anim";

/* The four steps of using a prompt, drawn with one from the old starter set:
   "Summarize an article" (pr_c1b1527c91244fb9). Its costs are what the live
   checker returned for it on 2026-12-14 (POST /api/public/prompts/score, the
   article blank still empty, so they are a floor). */

const TITLE = "Summarize an article";
const OPENING =
  "Summarize the article below for someone who doesn't have time to read it. Give the main point in one sentence, then 5 bullets with the key ideas in order of importance.";
const ARTICLE =
  "The city council voted 7 to 2 on Tuesday to add four miles of protected bike lanes on Main Street by next spring. Parking on the east side will move to two new lots behind the library.";

export function PickScene() {
  const rows = [TITLE, "Pull key facts from a document", "Explain the fine print", "What changed between two versions"];
  return (
    <div className={PANEL}>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <span className="text-[13px] font-semibold text-ink">Research & summaries</span>
        <span className="text-[12px] text-ink-4">Your team</span>
      </div>
      <ul className="p-2">
        {rows.map((r, i) => (
          <li key={r} className="xp-a relative rounded-md text-[14px]" style={a(150 + i * 110)}>
            <span className="block px-3 py-2.5 text-ink-2">{r}</span>
            {i === 0 && (
              <span className="xp-a absolute inset-0 flex items-center justify-between rounded-md bg-ink px-3 text-white" style={a(1300, "xp-pop", 300)}>
                {r}
                <Check className="size-4" />
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FillScene() {
  return (
    <div className={PANEL}>
      <div className="border-b px-4 py-3 text-[14px] font-semibold text-ink">{TITLE}</div>
      <div className="flex flex-col gap-4 p-4">
        <p className="text-[13.5px] leading-relaxed text-ink-3">{OPENING}</p>
        <div>
          <div className="mb-1.5 text-[12.5px] font-medium text-ink-2">Your article</div>
          <div className="relative min-h-[96px] rounded-md border border-dashed bg-page p-3">
            <span className="xp-a absolute left-3 top-3 text-[13px] text-ink-4" style={a(700, "xp-dim", 200)}>
              Paste it here
            </span>
            <p className="xp-a relative text-[13px] leading-relaxed text-ink" style={a(900, "xp-pop", 300)}>
              {ARTICLE}
            </p>
            <span className="xp-a pointer-events-none absolute -inset-px rounded-md border border-ink" style={a(900, "xp-fade", 300)} />
          </div>
        </div>
        <div className="xp-a flex items-center gap-2 text-[13px] text-safe" style={a(1700)}>
          <Check className="size-4" /> Your details go into the prompt
        </div>
      </div>
    </div>
  );
}

export function CheckScene() {
  const costs = [
    ["GPT-5 mini", "$0.0006"],
    ["Claude Haiku 4.5", "$0.0016"],
    ["Claude Sonnet 4.6", "$0.0048"],
  ];
  return (
    <div className={PANEL}>
      <div className="relative border-b p-4">
        <div className="text-[14px] font-semibold text-ink">{TITLE}</div>
        <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink-3">{OPENING}</p>
        <p className="mt-1 line-clamp-1 text-[13px] leading-relaxed text-ink-3">{ARTICLE}</p>
        <span className="xp-a absolute inset-x-0 h-[2px] bg-ink/60" style={a(100, "xp-scan", 1000)} />
      </div>
      <div className="xp-a flex items-start gap-3 border-b px-4 py-3.5" style={a(1150, "xp-pop", 300)}>
        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-safe">
          <Check className="size-3 text-white" strokeWidth={3} />
        </span>
        <span>
          <span className="block text-[14px] font-medium text-ink">Nothing to warn you about.</span>
          <span className="block text-[13px] text-ink-3">Arceo stays quiet unless something is wrong.</span>
        </span>
      </div>
      <div className="px-4 py-3">
        <div className="xp-a mb-1 text-[12.5px] text-ink-3" style={a(1700, "xp-fade")}>What it costs each time</div>
        {costs.map(([m, c], i) => (
          <div key={m} className="xp-a flex justify-between py-1 text-[13.5px]" style={a(1800 + i * 140)}>
            <span className="text-ink-2">{m}</span>
            <span className="tabular-nums text-ink">from {c}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SendScene() {
  const apps = ["Claude", "ChatGPT", "Cursor", "Lovable"];
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {apps.map((x, i) => (
          <span
            key={x}
            className="xp-a relative rounded-md border bg-white px-3.5 py-2 text-[13.5px] font-medium text-ink-2"
            style={i === 0 ? { animation: "xp-in 450ms cubic-bezier(0.22,1,0.36,1) 0ms both, xp-press 300ms ease 700ms both" } : a(i * 90)}
          >
            {x}
            {i === 0 && <span className="xp-a absolute -inset-px rounded-md border-2 border-ink" style={a(750, "xp-fade", 200)} />}
          </span>
        ))}
        <span className="xp-a px-1 text-[13px] text-ink-3" style={a(400)}>and 43 more</span>
      </div>

      <div className="xp-a overflow-hidden rounded-lg border bg-white shadow-sm" style={a(1050, "xp-pop", 400)}>
        <div className="flex items-center gap-1.5 border-b bg-page px-3 py-2">
          <span className="size-2 rounded-full bg-ink-4/50" />
          <span className="size-2 rounded-full bg-ink-4/50" />
          <span className="size-2 rounded-full bg-ink-4/50" />
          <span className="ml-2 text-[12px] text-ink-3">Claude</span>
        </div>
        <div className="flex h-[120px] items-end p-3">
          <div className="flex w-full items-end gap-2 rounded-lg border p-3">
            <p className="xp-a line-clamp-3 flex-1 text-[13px] leading-relaxed text-ink" style={a(1500, "xp-type", 900)}>
              {OPENING}
            </p>
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-ink">
              <ArrowUp className="size-4 text-white" />
            </span>
          </div>
        </div>
      </div>
      <div className="xp-a text-center text-[13px] text-ink-3" style={a(2500, "xp-fade")}>
        It opens with your prompt typed in. You press Enter.
      </div>
    </div>
  );
}
