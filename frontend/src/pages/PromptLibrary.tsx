/**
 * Prompts: the team's ready-made messages for an AI. Made to be obvious on the
 * first look (Akash, 2026-12-14: "a 5 year old should be able to use it"):
 * one header, one search box, cards with a name, one line and a big Use button,
 * a "How it works" strip, and a walkthrough that runs by itself the first time
 * ("Show me how" in the top bar runs it again). Cost, categories, sorting and
 * one-click Send live on the prompt itself, not on the cards.
 */

import { getUser } from "@/lib/api"
import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, Plus, Search, ScrollText } from "lucide-react"
import EmptyState from "@/components/shared/EmptyState"
import ErrorState from "@/components/shared/ErrorState"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import GetStarted from "@/components/prompts/GetStarted"
import StarterPicker from "@/components/prompts/StarterPicker"
import { useWorkspaceStore } from "@/store/workspace"
import { useWalkthrough } from "@/components/prompts/Walkthrough"
import { HowItWorks, OUTLINE, SimpleHeader } from "@/components/prompts/simple"
import { CARD, PAGE_PAD, Pill, SegControl } from "@/components/prompts/ui"
import { listPrompts, type PromptListItem } from "@/lib/promptsApi"
import { cardCost, orderForView } from "@/lib/promptLibrary"

type Scope = "all" | "public"

// Only when the company shares outside itself.
const SCOPES = [
  { value: "all", label: "Your team" },
  { value: "public", label: "Other companies" },
] as const

// A click on one of these inside a card is that control's, not the card's.
const INTERACTIVE = "a, button, input, textarea, select, summary, [role='button']"

function PromptCard({ p, href, onOpen, tour }: { p: PromptListItem; href: string; onOpen: () => void; tour?: boolean }) {
  // One card = a name, one line on what it does, and one big Use button.
  return (
    <div
      className="ag-card"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest(INTERACTIVE)) return
        if (window.getSelection?.()?.toString()) return   // they were selecting text
        onOpen()
      }}
      style={{ ...CARD, padding: "18px 18px 16px", cursor: "pointer", display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
        <Link to={href} title={p.title} style={{
          flex: 1, minWidth: 0, fontSize: 17, fontWeight: 600, color: "var(--ink-900)", letterSpacing: -0.2, textDecoration: "none",
          lineHeight: 1.3, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere",
        }}>
          {p.title}
        </Link>
        {p.owned && p.status === "draft" && <Pill>Only you</Pill>}
      </div>
      {p.description && (
        <p title={p.description} style={{
          fontSize: 15, color: "var(--ink-500)", margin: 0, lineHeight: 1.45,
          display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere",
        }}>
          {p.description}
        </p>
      )}
      <div style={{ marginTop: "auto", paddingTop: 8 }}>
        <Link to={href} data-tour={tour ? "use" : undefined} className="btn btn--primary btn--lg" style={{ width: "100%" }}>
          Use <ArrowRight size={16} />
        </Link>
      </div>
    </div>
  )
}

export default function PromptLibrary() {
  const canWrite = (getUser()?.role ?? "") !== "viewer"
  const navigate = useNavigate()
  const [scope, setScope] = useState<Scope>("all")
  const [q, setQ] = useState("")
  const [items, setItems] = useState<PromptListItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [starters, setStarters] = useState(false)
  // Other companies' prompts only when this company shares outside itself (Team page switch, off by default).
  const community = useWorkspaceStore((s) => s.community)
  const loadWorkspace = useWorkspaceStore((s) => s.load)
  useEffect(() => { if (community === null) loadWorkspace() }, [community, loadWorkspace])
  useEffect(() => { if (community === false && scope === "public") setScope("all") }, [community, scope])

  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      listPrompts(scope, q.trim() || undefined)
        .then((r) => { if (live) { setItems(r.prompts); setError(null) } })
        .catch((e: Error) => { if (live) setError(e.message) })
    }, q ? 250 : 0)
    return () => { live = false; clearTimeout(t) }
  }, [scope, q, reload])

  const searching = q.trim().length > 0
  const shown = useMemo(() => orderForView(items ?? [], "recent", searching, (p) => cardCost(p).value), [items, searching])

  // The walkthrough runs by itself the first time, once the cards are on screen.
  const admin = getUser()?.role === "admin"
  const empty = items !== null && items.length === 0 && !searching
  useWalkthrough("library", {
    ready: items !== null && !error,
    doneLabel: empty && canWrite ? (admin ? "Get started" : "Add a prompt") : "Got it",
    onFinish: empty && canWrite
      ? (admin ? () => document.getElementById("get-started")?.scrollIntoView({ behavior: "smooth", block: "start" }) : () => navigate("/prompts/new"))
      : undefined,
  })

  return (
    <div style={{ padding: PAGE_PAD, maxWidth: 1180 }}>
      <SimpleHeader
        title="Prompts"
        line="Ready-made messages for your AI. Pick one, give it your context, send it."
        // An empty library has its own big Add button below, so not a second one up here.
        action={canWrite && !empty && (
          <Button size="lg" data-tour="new-prompt" icon={<Plus size={16} />} onClick={() => navigate("/prompts/new")}>Add a prompt</Button>
        )}
      />

      <GetStarted libraryCount={scope === "all" && !searching ? (items?.length ?? 0) : 0} onStarters={() => setStarters(true)} reload={reload} />
      {starters && <StarterPicker onClose={() => setStarters(false)} onAdded={() => setReload((n) => n + 1)} />}
      {items !== null && items.length > 0 && <HowItWorks />}

      {/* No search box over an empty library: there's nothing to find yet. */}
      {(items === null || items.length > 0 || searching || scope === "public" || community) && (
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 18 }}>
        <div style={{ flex: "1 1 280px", maxWidth: 620 }} data-tour="search">
          <Input icon={<Search size={18} />} placeholder="What do you want to do? Like: reply to a customer" aria-label="Search prompts"
            value={q} onChange={(e) => setQ(e.target.value)} style={{ height: 48, fontSize: 16 }} />
        </div>
        {community && <SegControl options={SCOPES} value={scope} onChange={setScope} />}
      </div>
      )}

      {error ? (
        <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />
      ) : items === null ? (
        <div style={GRID} aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 150, borderRadius: 10 }} />)}
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<ScrollText size={22} />}
          title={searching ? "Nothing matches that" : scope === "public" ? "No prompts from other companies yet" : "No prompts yet"}
          body={searching ? "Try fewer words." : !canWrite ? "When your team adds prompts, they'll show up here." :
            "Add the messages you send to an AI every week. Or start with a few ready-made ones."}
          action={searching || !canWrite ? undefined : (
            <span style={{ display: "inline-flex", gap: 10, flexWrap: "wrap", justifyContent: "center", marginTop: 6 }}>
              <Button size="lg" data-tour={empty ? "new-prompt" : undefined} icon={<Plus size={16} />} onClick={() => navigate("/prompts/new")}>Add a prompt</Button>
              {scope !== "public" && <Button size="lg" variant="secondary" style={OUTLINE} onClick={() => setStarters(true)}>Add ready-made ones</Button>}
            </span>
          )}
        />
      ) : (
        <div style={GRID}>
          {shown.map((p, i) => <PromptCard key={p.id} p={p} tour={i === 0} href={`/prompts/${p.id}`} onOpen={() => navigate(`/prompts/${p.id}`)} />)}
        </div>
      )}
    </div>
  )
}

const GRID: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 290px), 1fr))", gap: 14 }
