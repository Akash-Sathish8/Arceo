import type { CSSProperties } from "react";

/** Style for an `.xp-a` element: which keyframes, when it starts and how long it runs (ms). */
export function a(delay: number, name = "xp-in", duration = 450, extra?: Record<string, string | number>): CSSProperties {
  return { "--xa": name, "--xt": `${delay}ms`, "--xd": `${duration}ms`, ...extra } as CSSProperties;
}

/** A white panel the scenes draw on. */
export const PANEL = "w-full max-w-[460px] rounded-lg border bg-white shadow-sm";
