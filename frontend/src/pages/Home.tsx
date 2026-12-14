/**
 * Home: the app split into its three jobs, in plain words, for people who
 * don't build software. Prompts (get more out of AI), Security (keep AI from
 * doing something it shouldn't), Cost (know what AI will cost).
 *
 * Every number here is the same number the area's own page shows; when one
 * can't be loaded, the card says nothing rather than a guess.
 */

import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, Banknote, ScrollText, ShieldCheck } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { apiFetch, getUser } from "@/lib/api"
import { fetchBatchSpendForecasts } from "@/lib/spendApi"
import { formatMoney } from "@/lib/format"

interface AreaCard {
  id: "prompts" | "security" | "cost"
  title: string
  Icon: LucideIcon
  promise: string
  stat: string | null
  links: { label: string; to: string; badge?: number }[]
}

export default function Home() {
  const [agents, setAgents] = useState<number | null>(null)
  const [pending, setPending] = useState<number | null>(null)
  const [monthly, setMonthly] = useState<number | null>(null)

  useEffect(() => {
    apiFetch<{ agents: unknown[] }>("/api/authority/agents")
      .then((d) => setAgents(d.agents?.length ?? 0))
      .catch(() => setAgents(null))
    apiFetch<{ approvals?: { status: string }[] }>("/api/approvals", { skipLogoutOn401: true })
      .then((d) => setPending((d.approvals ?? []).filter((a) => a.status === "PENDING_APPROVAL").length))
      .catch(() => setPending(null))
    // Same rule as the Spending page: only forecasts backed by real data are summed.
    fetchBatchSpendForecasts().then((f) => {
      const usable = Object.values(f).filter((m) => m && m.available !== false && m.point != null)
      setMonthly(usable.length ? usable.reduce((s, m) => s + (m?.point ?? 0), 0) : null)
    })
  }, [])

  const name = (() => {
    const email = (getUser() as { email?: string } | null)?.email ?? ""
    const first = (email.split("@")[0]?.split(/[._-]/)[0] ?? "").replace(/[0-9]+/g, "")
    return first ? first.charAt(0).toUpperCase() + first.slice(1) : ""
  })()

  const cards: AreaCard[] = [
    {
      id: "prompts",
      title: "Prompts",
      Icon: ScrollText,
      promise: "Get better answers from AI. Pick a ready-made prompt, fill in the blanks, and send it to the AI app you already use.",
      stat: null,
      links: [
        { label: "Browse prompts", to: "/prompts" },
        { label: "Multi-step prompts", to: "/prompt-workflows" },
      ],
    },
    {
      id: "security",
      title: "Security",
      Icon: ShieldCheck,
      promise: "Stop AI from doing something it shouldn't, like sending money or deleting files, until a person says yes.",
      stat: pending === null
        ? (agents === null ? null : `${agents} AI ${agents === 1 ? "tool" : "tools"} watched`)
        : pending > 0
          ? `${pending} ${pending === 1 ? "action is" : "actions are"} waiting for your OK`
          : agents
            ? `Nothing waiting · ${agents} AI ${agents === 1 ? "tool" : "tools"} watched`
            : "Nothing waiting",
      links: [
        { label: "Waiting for your OK", to: "/approvals", badge: pending ?? undefined },
        { label: "Your AI tools", to: "/agents" },
        { label: "Activity log", to: "/history" },
      ],
    },
    {
      id: "cost",
      title: "Cost",
      Icon: Banknote,
      promise: "Know what AI will cost before the bill arrives. See this month's estimate and get a warning when spending jumps.",
      stat: monthly === null ? null : `About ${formatMoney(monthly)} expected this month`,
      links: [
        { label: "See spending", to: "/spend" },
      ],
    },
  ]

  return (
    <div style={{ padding: "34px 40px 64px" }} className="home">
      <h1 style={{ fontSize: "var(--fs-page)", fontWeight: 600, color: "var(--ink-900)", lineHeight: 1.2, margin: 0 }}>
        {name ? `Hi ${name}` : "Welcome"}
      </h1>
      <p style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)", marginTop: 5, marginBottom: 28, maxWidth: 560, lineHeight: 1.5 }}>
        Arceo does three things for the AI your team uses. Pick one.
      </p>

      <div className="home-grid">
        {cards.map((c) => (
          <section key={c.id} className="home-card" aria-labelledby={`home-${c.id}`}>
            <Link to={c.links[0].to} className="home-card-head">
              <span className="home-icon"><c.Icon size={22} strokeWidth={1.7} /></span>
              <h2 id={`home-${c.id}`} className="home-title">{c.title}</h2>
              <p className="home-promise">{c.promise}</p>
              {c.stat && <p className="home-stat">{c.stat}</p>}
            </Link>
            <ul className="home-links">
              {c.links.map((l) => (
                <li key={l.to}>
                  <Link to={l.to}>
                    <span>{l.label}</span>
                    {l.badge ? <span className="home-badge">{l.badge > 99 ? "99+" : l.badge}</span> : null}
                    <ArrowRight size={15} strokeWidth={1.8} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <style>{`
        .home-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
        @media (max-width: 900px) { .home-grid { grid-template-columns: 1fr; } .home { padding: 24px 18px 48px !important; } }
        .home-card {
          display: flex; flex-direction: column;
          background: var(--card); border: 1px solid var(--line); border-radius: var(--radius-lg, 12px);
          box-shadow: var(--shadow-card-new); overflow: hidden;
        }
        .home-card-head { display: block; padding: 22px 22px 18px; text-decoration: none; color: inherit; flex: 1; }
        .home-card-head:hover .home-title { text-decoration: underline; text-underline-offset: 3px; }
        .home-icon {
          display: inline-grid; place-items: center; width: 40px; height: 40px; border-radius: 10px;
          background: var(--bg-sunken, #F4F4F5); color: var(--ink-900); margin-bottom: 14px;
        }
        .home-title { font-size: 20px; font-weight: 600; color: var(--ink-900); margin: 0 0 6px; }
        .home-promise { font-size: 14px; line-height: 1.5; color: var(--ink-500); margin: 0; }
        .home-stat { font-size: 14px; font-weight: 600; color: var(--ink-900); margin: 14px 0 0; }
        .home-links { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
        .home-links li + li { border-top: 1px solid var(--line); }
        .home-links a {
          display: flex; align-items: center; gap: 8px; padding: 12px 22px;
          font-size: 14px; color: var(--ink-900); text-decoration: none; transition: background .15s;
        }
        .home-links a:hover { background: var(--bg-sunken, #F4F4F5); }
        .home-links a span:first-child { flex: 1; }
        .home-links svg { color: var(--ink-500); }
        .home-badge {
          font-size: 11px; font-weight: 700; border-radius: 999px; padding: 1px 7px;
          background: var(--color-red-600, #DC2626); color: #fff;
        }
      `}</style>
    </div>
  )
}
