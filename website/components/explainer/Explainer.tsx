"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/* A short animated walk-through: numbered steps on one side, a stage on the
   other that plays each step's scene. It moves on by itself once it is on
   screen (pausing while the pointer is over it), and any step can be clicked.
   With reduced motion it never moves on by itself and scenes show their end. */

export type Step = { title: string; body: React.ReactNode; scene: React.ReactNode; ms?: number };

export default function Explainer({ steps, label }: { steps: Step[]; label: string }) {
  const [active, setActive] = useState(0);
  const [inView, setInView] = useState(false);
  const [reduced, setReduced] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const playing = inView && !reduced;
  const step = steps[active];

  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      className="xp grid overflow-hidden rounded-xl border bg-white lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
    >
      <ol className="order-2 divide-y border-t lg:order-1 lg:border-t-0 lg:border-r">
        {steps.map((s, i) => {
          const on = i === active;
          return (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-current={on ? "step" : undefined}
                className={cn(
                  "flex w-full gap-4 px-5 py-4 text-left transition-colors sm:px-6",
                  on ? "bg-white" : "hover:bg-page",
                )}
              >
                <span
                  className={cn(
                    "mt-px flex size-6 shrink-0 items-center justify-center rounded-full text-[12.5px] font-semibold tabular-nums transition-colors",
                    on ? "bg-ink text-white" : "bg-line-soft text-ink-3",
                  )}
                >
                  {i + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("text-[16px] font-semibold leading-snug transition-colors", on ? "text-ink" : "text-ink-3")}>
                    {s.title}
                  </span>
                  <span
                    className={cn(
                      "grid transition-[grid-template-rows] duration-300 ease-out",
                      on ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                    )}
                  >
                    <span className="overflow-hidden">
                      <span className="block pt-1.5 text-[15px] leading-relaxed text-ink-2">{s.body}</span>
                      <span className="mt-3 block h-[2px] overflow-hidden rounded-full bg-line-soft">
                        {on && playing && (
                          <span
                            key={active}
                            className="xp-bar block h-full bg-ink"
                            style={{ animationDuration: `${s.ms ?? 6000}ms` }}
                            onAnimationEnd={() => setActive((a) => (a + 1) % steps.length)}
                          />
                        )}
                      </span>
                    </span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div
        aria-hidden
        className="xp-stage relative order-1 flex h-[440px] items-center justify-center overflow-hidden bg-page px-4 py-6 sm:h-[440px] sm:px-8 lg:order-2 lg:h-auto lg:min-h-[460px]"
      >
        {/* Remounting replays the scene's animations from the start. */}
        <div key={`${active}-${inView}`} className="flex w-full justify-center">
          {step.scene}
        </div>
      </div>
    </div>
  );
}
