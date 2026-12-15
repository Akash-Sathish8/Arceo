import { PANEL, a } from "@/components/explainer/anim";
import { FORECAST } from "@/lib/demo";

/* The forecast and its three confidence levels are the product's own
   (backend/analysis/spend_forecast.py): Low is the agent's model and tools on
   default inputs, x0.50 to x3.00; Medium uses sandbox runs, x0.70 to x2.00;
   High needs 50 live calls over at least 3 days in a week, x0.85 to x1.15.
   Budget alerts fire at the threshold you set (default 80%) and the proxy turns
   away the call that would pass the cap (main.py _budget_gate). Spend alerts
   fire at 3x the trailing 7-day daily average, with the reasons spelled out. */

const MAX = 9000;
const POINT = 2840;
type Range = [number, number];
const RANGES: Record<"none" | "low" | "medium" | "high", Range> = {
  none: [POINT, POINT],
  low: [1420, 8520],
  medium: [1990, 5680],
  high: [2410, 3270],
};
const pct = (v: number) => `${(v / MAX) * 100}%`;
const usd = (v: number) => `$${v.toLocaleString("en-US")}`;

function ForecastBar({ from, to, level, basis }: { from: keyof typeof RANGES; to: keyof typeof RANGES; level: string; basis: string }) {
  const [l0, h0] = RANGES[from];
  const [l1, h1] = RANGES[to];
  return (
    <div className="px-4 pb-5 pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-[12px] text-ink-3">{FORECAST.agent}</div>
          <div className="text-[26px] font-semibold tracking-[-0.02em] text-ink">
            {FORECAST.point}
            <span className="text-[14px] font-normal text-ink-3"> a month</span>
          </div>
        </div>
        <span className="xp-a rounded-md border px-2 py-1 text-[12px] font-medium text-ink-2" style={a(900, "xp-pop", 300)}>
          {level} confidence
        </span>
      </div>
      <div className="relative mt-6 h-8">
        <div className="absolute inset-x-0 top-1/2 h-px bg-border" style={{ background: "var(--border)" }} />
        <div
          className="xp-a absolute top-1/2 h-3 -translate-y-1/2 rounded-full bg-ink/15"
          style={a(250, "xp-range", 900, { "--l0": pct(l0), "--w0": pct(h0 - l0), left: pct(l1), width: pct(h1 - l1) })}
        />
        <div className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink" style={{ left: pct(POINT) }} />
      </div>
      <div className="relative h-5 text-[12px] tabular-nums text-ink-4">
        {[0, 3000, 6000, 9000].map((t) => (
          <span key={t} className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style={{ left: pct(t) }}>
            {t === 0 ? "$0" : `$${t / 1000}k`}
          </span>
        ))}
      </div>
      <div className="xp-a mt-3 text-[14px] text-ink" style={a(1000, "xp-fade")}>
        Between <span className="font-semibold tabular-nums">{usd(l1)}</span> and{" "}
        <span className="font-semibold tabular-nums">{usd(h1)}</span>
      </div>
      <div className="xp-a text-[12.5px] text-ink-3" style={a(1100, "xp-fade")}>{basis}</div>
    </div>
  );
}

export function EstimateScene() {
  return (
    <div className={PANEL}>
      <ForecastBar from="none" to="low" level="Low" basis="From the agent's model and tools, before it has run" />
    </div>
  );
}

export function SandboxScene() {
  return (
    <div className={PANEL}>
      <ForecastBar from="low" to="medium" level="Medium" basis="From test runs in the sandbox" />
    </div>
  );
}

export function LiveScene() {
  return (
    <div className={PANEL}>
      <ForecastBar from="medium" to="high" level="High" basis={FORECAST.basis} />
      <ul className="border-t px-4 py-2">
        {FORECAST.rows.map((r, i) => (
          <li key={r.item} className="xp-a flex justify-between gap-4 py-1 text-[12.5px]" style={a(1500 + i * 120)}>
            <span className="truncate text-ink-2">{r.item}</span>
            <span className="tabular-nums text-ink">{r.perMonth}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BudgetScene() {
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-3">
      <div className={PANEL}>
        <div className="px-4 pb-5 pt-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[13px] font-semibold text-ink">{FORECAST.agent}</span>
            <span className="text-[12.5px] text-ink-3">Budget {FORECAST.budget} a month</span>
          </div>
          <div className="relative mt-5 h-3 overflow-hidden rounded-full bg-line-soft">
            <div className="xp-a absolute inset-0 origin-left rounded-full bg-ink" style={a(200, "xp-grow-x", 1300, { transform: "scaleX(0.8)" })} />
            <div className="xp-a absolute inset-0 origin-left rounded-full bg-critical" style={a(2600, "xp-grow-x", 900, { "--f0": 0.8, transform: "scaleX(1)" })} />
          </div>
          <div className="relative mt-1.5 h-4 text-[11.5px] text-ink-4">
            <span className="absolute -translate-x-1/2" style={{ left: "80%" }}>alert at 80%</span>
          </div>
        </div>
      </div>
      <div className="xp-a rounded-lg border bg-white p-3 text-[13px] leading-snug shadow-sm" style={a(1500, "xp-pop", 300)}>
        <div className="font-semibold text-ink">Arceo budget alert</div>
        <div className="mt-0.5 text-ink-2">
          This agent has spent <b>$2,800</b> this month, which is <b>80%</b> of its <b>$3,500</b> budget.
        </div>
      </div>
      <div className="xp-a rounded-lg border border-critical-line bg-critical-bg p-3 text-[13px] leading-snug text-critical" style={a(3500, "xp-pop", 300)}>
        At $3,500, the next call through Arceo is turned away before it&apos;s paid for.
      </div>
    </div>
  );
}

const DAYS = [94, 91, 97, 90, 96, 93, 95];

export function SpikeScene() {
  const top = 330;
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-3">
      <div className={PANEL}>
        <div className="flex items-baseline justify-between px-4 pt-4">
          <span className="text-[13px] font-semibold text-ink">Spend per day</span>
          <span className="text-[12px] text-ink-4">last 8 days</span>
        </div>
        <div className="relative mx-4 mb-4 mt-3 flex h-[130px] items-end gap-2">
          <div className="absolute inset-x-0 border-t border-dashed" style={{ bottom: `${(95 / top) * 100}%` }} />
          {[...DAYS, 322].map((v, i) => (
            <div
              key={i}
              className={`xp-a flex-1 origin-bottom rounded-t-sm ${i === DAYS.length ? "bg-critical" : "bg-ink/20"}`}
              style={{ ...a(i === DAYS.length ? 1100 : 100 + i * 70, "xp-grow-y", i === DAYS.length ? 700 : 400), height: `${(v / top) * 100}%` }}
            />
          ))}
        </div>
      </div>
      <div className="xp-a rounded-lg border bg-white p-3 text-[13px] leading-snug shadow-sm" style={a(1900, "xp-pop", 300)}>
        <div className="font-semibold text-ink">Arceo spend alert</div>
        <div className="mt-0.5 text-ink-2">
          In the last 24 hours this agent spent <b>$322</b>, <b>3.4x</b> its usual daily rate (~$95/day).
        </div>
        <div className="mt-1 text-ink-2">
          <b>What changed:</b> call volume is 3.3x its usual daily rate.
        </div>
      </div>
    </div>
  );
}
