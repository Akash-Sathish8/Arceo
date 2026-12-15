/**
 * The simple Prompts look: numbered steps, one big button per screen, plain
 * words. Shared by the library, a prompt, writing a prompt, Connect and Team.
 */

import { useState } from "react"
import { Check, X } from "lucide-react"
import { CARD } from "@/components/prompts/ui"

/** A big numbered step: "1  Give it your context". */
export function StepCard({ n, title, hint, children, tour, done }: {
  n: number
  title: string
  hint?: React.ReactNode
  children?: React.ReactNode
  tour?: string
  done?: boolean
}) {
  return (
    <section data-tour={tour} aria-label={`Step ${n}: ${title}`} style={{ ...CARD, padding: "20px 22px" }}>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        <StepNumber n={n} done={done} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, margin: "3px 0 0", color: "var(--ink-900)", lineHeight: 1.3 }}>{title}</h2>
          {hint && <p style={{ fontSize: 15, color: "var(--ink-500)", margin: "4px 0 0", lineHeight: 1.5 }}>{hint}</p>}
          {children && <div style={{ marginTop: 14 }}>{children}</div>}
        </div>
      </div>
    </section>
  )
}

export function StepNumber({ n, done, size = 32 }: { n: number; done?: boolean; size?: number }) {
  return (
    <span aria-hidden style={{
      width: size, height: size, borderRadius: size, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.48, fontWeight: 700, background: done ? "var(--ink-900)" : "var(--accent-soft, #EEF2FF)",
      color: done ? "var(--paper, #fff)" : "var(--accent-ink, #1E1B4B)",
    }}>
      {done ? <Check size={size * 0.5} /> : n}
    </span>
  )
}

const STRIP_KEY = "arceo.howItWorks.hidden"

/** "How it works" in three pictures-in-words, on the library until "Got it". */
export function HowItWorks() {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(STRIP_KEY) === "1" } catch { return false } })
  if (hidden) return null
  const steps = [
    { title: "Pick a prompt", body: "Find one below, or search." },
    { title: "Give it your context", body: "Type your own details in the boxes." },
    { title: "Send it to your AI", body: "ChatGPT, Claude, or copy it." },
  ]
  return (
    <section aria-label="How it works" style={{ ...CARD, padding: "16px 18px", marginBottom: 18, position: "relative" }}>
      <button type="button" aria-label="Hide how it works" onClick={() => { try { localStorage.setItem(STRIP_KEY, "1") } catch { /* ignore */ } setHidden(true) }}
        style={{ position: "absolute", top: 10, right: 10, border: 0, background: "none", cursor: "pointer", color: "var(--ink-400)", padding: 4, lineHeight: 0 }}>
        <X size={16} />
      </button>
      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--ink-500)", marginBottom: 12 }}>How it works</div>
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 14 }}>
        {steps.map((s, i) => (
          <li key={s.title} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <StepNumber n={i + 1} />
            <span>
              <span style={{ display: "block", fontSize: 16, fontWeight: 600, color: "var(--ink-900)" }}>{s.title}</span>
              <span style={{ display: "block", fontSize: 14, color: "var(--ink-500)", marginTop: 2 }}>{s.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** The page title for the simple pages: big, one plain line under it. */
export function SimpleHeader({ title, line, back, action }: { title: string; line?: string; back?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <header style={{ marginBottom: 22 }}>
      {back}
      <div style={{ display: "flex", gap: 16, alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 28, fontWeight: 700, color: "var(--ink-900)", lineHeight: 1.2, margin: 0, letterSpacing: -0.4, overflowWrap: "anywhere" }}>{title}</h1>
          {line && <p style={{ fontSize: 16, color: "var(--ink-500)", margin: "6px 0 0", lineHeight: 1.5, maxWidth: 620 }}>{line}</p>}
        </div>
        {action}
      </div>
    </header>
  )
}

/** A plain outlined button look for the simple pages (the app's grey "secondary" reads as switched off). */
export const OUTLINE: React.CSSProperties = { background: "var(--card, #fff)", color: "var(--ink-900)", borderColor: "var(--line)" }
