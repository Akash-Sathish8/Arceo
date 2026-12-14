"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ORDER, POINT, PRESETS, STATIONS, TIERS, byId, decide, usd, type Effect, type StationId, type TierId } from "./data";
import type { Run } from "./Scene";

/* The interactive diagram: a 3D model of the app on the left, the words on
   the right. The scene only loads in the browser (WebGL), and the whole story
   is also told in plain text below it on the page. */

const Scene = dynamic(() => import("./Scene"), { ssr: false, loading: () => null });

const EFFECT_TEXT: Record<Effect, string> = { ALLOW: "Allow", REQUIRE_APPROVAL: "Require approval", BLOCK: "Block" };
const EFFECT_CLASS: Record<Effect, string> = {
  ALLOW: "border-safe-line bg-safe-bg text-safe",
  REQUIRE_APPROVAL: "border-caution-line bg-caution-bg text-caution",
  BLOCK: "border-critical-line bg-critical-bg text-critical",
};

interface LogLine { key: number; action: string; effect: Effect; why: string; outcome: string }

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function Machine() {
  const [focus, setFocus] = useState<StationId | null>(null);
  const [hovered, setHovered] = useState<StationId | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState({ approvals: 0, executed: 0, blocked: 0 });
  const [pending, setPending] = useState<Run[]>([]);
  const [auditRows, setAuditRows] = useState(6);
  const [log, setLog] = useState<LogLine[]>([]);
  const [tier, setTier] = useState<TierId>("HIGH");
  const [amount, setAmount] = useState(1200);
  const [gl, setGl] = useState<boolean | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setGl(hasWebGL());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const on = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const idx = focus ? ORDER.indexOf(focus) : -1;
  const station = focus ? byId(focus) : null;
  const go = useCallback((d: number) => {
    const next = idx === -1 ? (d > 0 ? 0 : ORDER.length - 1) : (idx + d + ORDER.length) % ORDER.length;
    setFocus(ORDER[next]);
  }, [idx]);

  function send(presetId: string) {
    if (busy) return;
    const p = PRESETS.find((x) => x.id === presetId)!;
    const params = p.id === "refund" ? { amount } : p.params ?? {};
    const d = decide(p.action, params);
    const exit = d.effect === "ALLOW" ? "executed" : d.effect === "BLOCK" ? "blocked" : "approvals";
    const key = Date.now();
    const label = p.id === "refund" ? `${p.action}  amount=${amount}` : p.action;
    setFocus("gate");
    setBusy(true);
    setRun({ key, action: label, effect: d.effect, exit });
    const chain = p.context ? ` It comes ${p.context}, the pattern Arceo flagged as Customer data sent outside.` : "";
    const outcome = exit === "executed"
      ? "Executed, and written to History."
      : exit === "blocked"
        ? "Blocked, sent to Slack if you connected it, and written to History."
        : "Held in Approvals until someone decides. Written to History.";
    setLog((l) => [{ key, action: label, effect: d.effect, why: d.why + chain, outcome }, ...l].slice(0, 4));
  }

  const onRunDone = useCallback((r: Run) => {
    setCounts((c) => ({ ...c, [r.exit]: c[r.exit] + 1 }));
    setAuditRows((n) => n + 1);
    if (r.exit === "approvals") setPending((p) => [...p, r]);
    setRun(null);
    setBusy(false);
  }, []);

  function decidePending(approve: boolean) {
    const r = pending[0];
    if (!r) return;
    setPending((p) => p.slice(1));
    setCounts((c) => ({ ...c, approvals: c.approvals - 1, [approve ? "executed" : "blocked"]: c[approve ? "executed" : "blocked"] + 1 }));
    setAuditRows((n) => n + 1);
    setLog((l) => [{
      key: Date.now(), action: r.action, effect: approve ? "ALLOW" : "BLOCK",
      why: approve ? "Approved by a person in Approvals." : "Rejected by a person in Approvals.",
      outcome: approve ? "The agent goes ahead. Written to History." : "The agent is told no. Written to History.",
    } as LogLine, ...l].slice(0, 4));
  }

  const runtime = focus === "gate" || focus === "policies" || focus === "approvals" || focus === "audit";
  const t = TIERS.find((x) => x.id === tier)!;
  const refundDecision = useMemo(() => decide("stripe.create_refund", { amount }), [amount]);

  return (
    <div className="overflow-hidden rounded-xl border bg-white">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* The model */}
        <div className="relative h-[460px] overflow-hidden border-b bg-page sm:h-[560px] lg:h-[680px] lg:border-r lg:border-b-0">
          {gl === false && (
            <div className="flex h-full items-center justify-center p-8 text-center text-[15px] leading-relaxed text-ink-3">
              Your browser can&apos;t draw the 3D model, so the steps are on the right and written out below.
            </div>
          )}
          {gl && (
            <Scene
              focus={focus}
              hovered={hovered}
              onHover={setHovered}
              onPick={setFocus}
              run={run}
              onRunDone={onRunDone}
              counts={counts}
              auditRows={auditRows}
              tier={tier}
              reducedMotion={reducedMotion}
            />
          )}
          <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-3">
            <p className="hidden max-w-[300px] text-[12.5px] leading-relaxed text-ink-3 sm:block">
              Click any part to look closer. Drag to turn the model.
            </p>
            {focus && (
              <button
                onClick={() => setFocus(null)}
                className="pointer-events-auto ml-auto flex h-8 items-center gap-1.5 rounded-md border bg-white px-2.5 text-[13px] text-ink-2 shadow-xs hover:text-ink"
              >
                <Maximize2 className="size-3.5" /> Whole map
              </button>
            )}
          </div>
        </div>

        {/* The words */}
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <span className="num text-[13px] text-ink-3">
              {idx === -1 ? `${ORDER.length} parts` : `${idx + 1} of ${ORDER.length} · ${station!.lane}`}
            </span>
            <div className="flex gap-1">
              <button onClick={() => go(-1)} aria-label="Previous part" className="flex size-8 items-center justify-center rounded-md border text-ink-2 hover:bg-line-soft"><ArrowLeft className="size-4" /></button>
              <button onClick={() => go(1)} aria-label="Next part" className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-white">
                {idx === -1 ? "Start" : "Next"} <ArrowRight className="size-4" />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 lg:max-h-[620px]" aria-live="polite">
            {!station && (
              <>
                <h3 className="text-[20px] font-semibold tracking-[-0.015em] text-ink">The whole app on one table</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
                  Follow the line from Connect an agent to History. The first half happens before an agent goes live, the
                  second on every action once it is live. The prompt library has a row of its own.
                </p>
                <ul className="mt-5 flex flex-col">
                  {STATIONS.map((s, i) => (
                    <li key={s.id}>
                      <button
                        onClick={() => setFocus(s.id)}
                        onMouseEnter={() => setHovered(s.id)}
                        onMouseLeave={() => setHovered(null)}
                        className="flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left hover:bg-line-soft"
                      >
                        <span className="num w-5 shrink-0 text-[12.5px] text-ink-4">{i + 1}</span>
                        <span className="text-[14.5px] text-ink">{s.name}</span>
                        <span className="ml-auto text-[12px] text-ink-4">{s.lane}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {station && (
              <>
                <h3 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">{station.name}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{station.body}</p>
                <ul className="mt-4 flex flex-col gap-1.5 border-l-2 pl-3">
                  {station.facts.map((f) => <li key={f} className="text-[13.5px] leading-relaxed text-ink-3">{f}</li>)}
                </ul>

                {focus === "spend" && (
                  <div className="mt-6">
                    <div className="text-[13px] font-semibold text-ink">How sure the forecast is</div>
                    <div className="mt-2 grid grid-cols-3 gap-1 rounded-md bg-line-soft p-1" role="group" aria-label="Forecast confidence">
                      {TIERS.map((x) => (
                        <button key={x.id} onClick={() => setTier(x.id)} aria-pressed={tier === x.id}
                          className={cn("h-8 rounded-[5px] text-[12.5px]", tier === x.id ? "bg-white font-medium text-ink shadow-xs" : "text-ink-3 hover:text-ink")}>
                          {x.id === "LOW" ? "Low" : x.id === "MEDIUM" ? "Medium" : "High"}
                        </button>
                      ))}
                    </div>
                    <p className="mt-3 text-[14px] leading-relaxed text-ink-2">{t.how}</p>
                    <p className="num mt-1 text-[14px] text-ink">
                      {usd(POINT)}/mo, somewhere between <b className="font-semibold">{usd(POINT * t.lo)}</b> and <b className="font-semibold">{usd(POINT * t.hi)}</b>
                    </p>
                  </div>
                )}

                {runtime && (
                  <div className="mt-6">
                    <div className="text-[13px] font-semibold text-ink">Send an action through</div>
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      {PRESETS.map((p) => (
                        <button key={p.id} onClick={() => send(p.id)} disabled={busy}
                          className="h-9 rounded-md border px-2 text-[13px] text-ink-2 hover:bg-line-soft hover:text-ink disabled:opacity-50">
                          {p.label}
                        </button>
                      ))}
                    </div>
                    <label className="mt-3 flex items-center gap-3 text-[13px] text-ink-3">
                      <span className="shrink-0">Refund amount</span>
                      <input type="range" min={50} max={3000} step={50} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="min-w-0 flex-1 accent-[#2e2e2e]" />
                      <span className="num w-14 shrink-0 text-right font-medium text-ink">${amount.toLocaleString("en-US")}</span>
                    </label>
                    <p className="mt-1 text-[12.5px] text-ink-4">At this amount a refund gets: {EFFECT_TEXT[refundDecision.effect]}</p>

                    {pending.length > 0 && (
                      <div className="mt-4 rounded-md border border-caution-line bg-caution-bg p-3">
                        <div className="text-[13px] font-semibold text-caution">Waiting in Approvals: {pending.length}</div>
                        <div className="mt-1 font-mono text-[12px] text-ink-2">{pending[0].action}</div>
                        <div className="mt-2.5 flex gap-2">
                          <button onClick={() => decidePending(true)} className="h-8 rounded-md bg-primary px-3 text-[13px] font-medium text-white">Approve</button>
                          <button onClick={() => decidePending(false)} className="h-8 rounded-md border bg-white px-3 text-[13px] text-ink-2">Reject</button>
                        </div>
                      </div>
                    )}

                    {log.length > 0 && (
                      <ol className="mt-4 flex flex-col gap-2">
                        {log.map((l, i) => (
                          <li key={l.key} className={cn("rounded-md border p-3", i > 0 && "opacity-60")}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[12px] text-ink">{l.action}</span>
                              <span className={cn("rounded-sm border px-1.5 text-[11.5px] font-medium", EFFECT_CLASS[l.effect])}>{EFFECT_TEXT[l.effect]}</span>
                            </div>
                            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{l.why} {l.outcome}</p>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
