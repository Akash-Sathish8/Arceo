/**
 * "Connect an AI app": one address for every AI app (Claude, ChatGPT,
 * Copilot, coding tools). The app finds Arceo's sign-in by itself; the person
 * clicks Allow on /connect/allow (backend prompts/oauth.py). Coding tools that
 * can't sign in can still use a key (the older path, under "Use a key instead").
 *
 * Then, in the app: "find me an Arceo prompt for...", "save this as an Arceo
 * prompt", or "run my Arceo prompt" after Send to... -> My AI app.
 *
 * Connected apps lists both kinds, with Disconnect. Admins can switch to
 * everyone in the workspace and disconnect anyone's.
 *
 * A key is shown once and never stored in the browser.
 */

import { useCallback, useEffect, useRef, useState } from "react"
import { Check, Copy, ExternalLink, KeyRound, Plug, Send } from "lucide-react"
import PageHeader from "@/components/shared/PageHeader"
import ErrorState from "@/components/shared/ErrorState"
import { toast } from "@/components/shared/Toast"
import { Button } from "@/components/ui/Button"
import { CopyLine } from "@/components/prompts/SendDialog"
import { CARD, EYEBROW, FIELD, Label, PAGE_PAD, SegControl } from "@/components/prompts/ui"
import {
  createAgentToken, disconnect, forgetLiveConnection, listConnections, listSends, mcpUrl, sendTestToAgent, testOutcome, waitingSends,
  type Connection, type NewAgentToken,
} from "@/lib/agentApi"
import { getUser } from "@/lib/api"
import { CONNECTED_SAY, connectSetups, copyText, type ConnectSetup } from "@/lib/agentTargets"
import { timeAgo } from "@/lib/utils"

const POLL_MS = 2_000
const TEST_WAIT_MS = 5 * 60_000

function CodeBlock({ code, label }: { code: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <div style={{ position: "relative", minWidth: 0 }}>
      <pre style={{
        margin: 0, padding: "10px 12px", paddingRight: 92, background: "var(--paper-2)", border: "1px solid var(--line)",
        borderRadius: "var(--radius-md)", fontFamily: "var(--font-mono)", fontSize: "var(--fs-small)", lineHeight: 1.5,
        color: "var(--ink-800)", whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 260, overflow: "auto",
      }}>
        {code}
      </pre>
      <div style={{ position: "absolute", top: 6, right: 6 }}>
        <Button size="sm" variant="secondary" aria-label={label} icon={done ? <Check size={13} /> : <Copy size={13} />}
          onClick={() => {
            void copyText(code).then((ok) => {
              if (ok) { setDone(true); window.setTimeout(() => setDone(false), 1600) } else toast("Couldn't copy. Select it and copy it.", "error")
            })
          }}>
          {done ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  )
}

function SetupSteps({ setup }: { setup: ConnectSetup }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
      <p style={{ fontSize: "var(--fs-small)", color: "var(--ink-700)", margin: 0, lineHeight: 1.5 }}>{setup.where}</p>
      {setup.installUrl && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <a href={setup.installUrl} className="btn btn--primary" style={{ textDecoration: "none" }}>
            <Plug size={14} aria-hidden /> Add to {setup.name}
          </a>
          <span style={{ fontSize: "var(--fs-micro)", color: "var(--ink-500)" }}>Opens {setup.name} and asks you to confirm.</span>
        </div>
      )}
      {setup.code && <CodeBlock code={setup.code} label={`Copy the ${setup.name} setup`} />}
      <a href={setup.docs} target="_blank" rel="noopener noreferrer"
        style={{ fontSize: "var(--fs-small)", color: "var(--ink-500)", display: "inline-flex", gap: 4, alignItems: "center", width: "fit-content" }}>
        {setup.name}'s own instructions <ExternalLink size={12} aria-hidden />
      </a>
    </div>
  )
}

type TestState =
  | { phase: "idle" }
  // `earlier`: sends that were already waiting. Any of them being picked up proves the connection too.
  | { phase: "waiting"; id: string; since: number; earlier: string[] }
  | { phase: "got-it"; earlier: boolean }
  | { phase: "timed-out" }

type AppTab = "claude" | "chatgpt" | "copilot" | "coding"

const APP_TABS: readonly { value: AppTab; label: string }[] = [
  { value: "claude", label: "Claude" },
  { value: "chatgpt", label: "ChatGPT" },
  { value: "copilot", label: "Copilot" },
  { value: "coding", label: "Coding tools" },
]

/** Plain steps per app. Each ends on Arceo's Allow page. */
const claudeCodeAdd = (url: string) => `claude mcp add --transport http --scope user arceo ${url}`

function steps(tab: AppTab): string[] {
  switch (tab) {
    case "claude":
      return [
        "In Claude (web or desktop), open Settings, then Connectors.",
        "Click Add custom connector. Name it Arceo and paste the address.",
        "Click Connect. An Arceo page opens: click Allow.",
      ]
    case "chatgpt":
      return [
        "In ChatGPT, open Settings, then Apps (called Connectors on some plans).",
        "Create a new app. Name it Arceo, paste the address, and pick OAuth for sign-in. If you don't see Create, turn on Developer mode under Advanced.",
        "An Arceo page opens: click Allow.",
      ]
    case "copilot":
      return [
        "In Microsoft Copilot Studio, open your agent, then Tools, then Add a tool.",
        "Choose New tool, then Model Context Protocol. Paste the address and pick OAuth 2.0 with dynamic discovery.",
        "Create it, then connect. An Arceo page opens: click Allow.",
      ]
    case "coding":
      return [
        "Claude Code: run the line below once in your terminal, then type /mcp and pick Arceo to sign in.",
        "Cursor, VS Code, Windsurf and others: add a remote MCP server with this address. They open the Arceo page when it's needed.",
        "Click Allow on the Arceo page.",
      ]
  }
}

const TRY_SAYING = [
  "Find me an Arceo prompt for a staff FAQ",
  "Save what I just asked as an Arceo prompt",
  CONNECTED_SAY,
]

export default function PromptsConnect() {
  const url = mcpUrl()
  const isAdmin = (getUser()?.role ?? "") === "admin"
  const [tab, setTab] = useState<AppTab>("claude")
  const [everyone, setEveryone] = useState(false)
  const [rows, setRows] = useState<Connection[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showKey, setShowKey] = useState(false)
  const [label, setLabel] = useState("")
  const [creating, setCreating] = useState(false)
  const [fresh, setFresh] = useState<NewAgentToken | null>(null)
  const [agent, setAgent] = useState("claude-code")
  const [test, setTest] = useState<TestState>({ phase: "idle" })
  const [confirmOff, setConfirmOff] = useState<string | null>(null)
  const pollRef = useRef<number | null>(null)

  const load = useCallback(() => {
    listConnections(everyone)
      .then((r) => { setRows(r); setLoadError(null) })
      .catch((e: Error) => setLoadError(e.message))
  }, [everyone])
  useEffect(load, [load])

  // Watch for the test send being picked up.
  useEffect(() => {
    if (test.phase !== "waiting") return
    const tick = () => {
      if (Date.now() - test.since > TEST_WAIT_MS) { setTest({ phase: "timed-out" }); return }
      listSends()
        .then((list) => {
          const got = testOutcome(list, test.id, test.earlier)
          if (got !== "waiting") { setTest({ phase: "got-it", earlier: got === "got-earlier" }); load() }
        })
        .catch(() => { /* keep waiting; a blip shouldn't end the test */ })
    }
    pollRef.current = window.setInterval(tick, POLL_MS)
    return () => { if (pollRef.current) window.clearInterval(pollRef.current) }
  }, [test, load])

  async function create() {
    setCreating(true)
    try {
      setFresh(await createAgentToken(label.trim() || "My agent"))
      setLabel("")
      load()
    } catch (e) {
      toast((e as Error).message, "error")
    } finally {
      setCreating(false)
    }
  }

  async function runTest() {
    try {
      const earlier = await listSends().then((l) => waitingSends(l).map((x) => x.id), () => [] as string[])
      const r = await sendTestToAgent()
      setTest({ phase: "waiting", id: r.id, since: Date.now(), earlier })
    } catch (e) {
      toast((e as Error).message, "error")
    }
  }

  async function turnOff(c: Connection) {
    if (confirmOff !== c.id) { setConfirmOff(c.id); return }
    try {
      await disconnect(c.id)
      forgetLiveConnection()
      if (fresh?.id === c.id) setFresh(null)
      setConfirmOff(null)
      toast(`Disconnected ${c.name}. It can't use your prompts any more.`)
      load()
    } catch (e) {
      toast((e as Error).message, "error")
    }
  }

  const active = (rows ?? []).filter((c) => !c.revoked_at)
  const mineActive = active.filter((c) => c.mine)
  const setups = fresh ? connectSetups(url, fresh.token) : []
  const popular = setups.filter((s) => s.popular)
  const current = setups.find((s) => s.id === agent) ?? popular[0]
  const small = { fontSize: "var(--fs-small)", color: "var(--ink-500)", lineHeight: 1.5 } as const

  return (
    <div style={{ padding: PAGE_PAD, maxWidth: 920 }}>
      <PageHeader
        title="Connect an AI app"
        description="Use your team's prompts inside Claude, ChatGPT, Copilot or a coding tool. Paste one address, click Allow, done."
      />

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* The address + per-app steps */}
        <section style={CARD} aria-labelledby="connect-address">
          <h2 id="connect-address" style={{ fontSize: "var(--fs-title)", fontWeight: 600, margin: "0 0 4px" }}>Your Arceo address</h2>
          <p style={{ ...small, margin: "0 0 10px" }}>Paste it into your AI app. It asks you to sign in to Arceo and click Allow.</p>
          <div style={{ maxWidth: 560 }}><CopyLine text={url} label="Copy the address" /></div>

          <div style={{ marginTop: 18 }}>
            <SegControl options={APP_TABS} value={tab} onChange={setTab} />
          </div>
          <ol style={{ margin: "14px 0 0", paddingLeft: 20, display: "flex", flexDirection: "column", gap: 8 }}>
            {steps(tab).map((t) => (
              <li key={t} style={{ fontSize: "var(--fs-body)", color: "var(--ink-800)", lineHeight: 1.5, overflowWrap: "anywhere" }}>{t}</li>
            ))}
          </ol>

          {(tab === "claude" || tab === "chatgpt") && (
            <div style={{ marginTop: 14, borderTop: "1px solid var(--line-soft)", paddingTop: 12 }}>
              <h3 style={{ fontSize: "var(--fs-body)", fontWeight: 600, margin: "0 0 4px", color: "var(--ink-900)" }}>Set it up for your whole company</h3>
              <p style={{ ...small, margin: 0, lineHeight: 1.5 }}>
                {tab === "claude"
                  ? "On Claude Team or Enterprise, an owner adds Arceo once: Organization settings, then Connectors, then Add a custom connector with this address. Everyone else then finds Arceo under Connectors and clicks Connect."
                  : "On ChatGPT Business or Enterprise, a workspace admin adds Arceo once from the Admin Console (Apps or Plugins) with this address, and publishes it to the workspace. Everyone else then connects it."}
                {" "}Each person signs in with the Arceo account they joined your team with, so they see your team's prompts.
              </p>
            </div>
          )}

          {tab === "coding" && (
            <div style={{ maxWidth: 640, marginTop: 10 }}>
              <CopyLine text={claudeCodeAdd(url)} label="Copy the Claude Code line" />
            </div>
          )}

          {tab === "coding" && (
            <div style={{ marginTop: 14, borderTop: "1px solid var(--line-soft)", paddingTop: 12 }}>
              {!showKey ? (
                <button type="button" onClick={() => setShowKey(true)}
                  style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: "var(--ink-600)", fontSize: "var(--fs-small)", textDecoration: "underline" }}>
                  Your tool can't sign in? Use a key instead
                </button>
              ) : !fresh ? (
                <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                  <div style={{ flex: "1 1 220px", maxWidth: 320 }}>
                    <Label htmlFor="key-label">Name the key (optional)</Label>
                    <input id="key-label" style={FIELD} value={label} maxLength={60} placeholder="My laptop"
                      onChange={(e) => setLabel(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") void create() }} />
                  </div>
                  <Button icon={<KeyRound size={14} />} loading={creating} onClick={() => void create()}>Make a key</Button>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <p style={{ fontSize: "var(--fs-small)", color: "var(--ink-700)", margin: 0, lineHeight: 1.5 }}>
                    Here's your key. <b>Copy it now: you won't see it again.</b> Keep it private, like a password.
                  </p>
                  <CopyLine text={fresh.token} label="Copy the key" />
                  <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <SegControl options={popular.map((s) => ({ value: s.id, label: s.name }))}
                      value={popular.some((s) => s.id === agent) ? agent : ("" as string)} onChange={setAgent} />
                    <select aria-label="Other tools" style={{ ...FIELD, width: "auto", minWidth: 170 }}
                      value={popular.some((s) => s.id === agent) ? "" : agent}
                      onChange={(e) => { if (e.target.value) setAgent(e.target.value) }}>
                      <option value="">Other tools…</option>
                      {setups.filter((s) => !s.popular).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  {current && <SetupSteps setup={current} />}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Try saying */}
        <section style={CARD} aria-labelledby="connect-try">
          <h2 id="connect-try" style={{ fontSize: "var(--fs-title)", fontWeight: 600, margin: "0 0 4px" }}>Then try saying</h2>
          <p style={{ ...small, margin: "0 0 10px" }}>
            Your AI app finds and fills in your team's prompts, and asks before saving anything. New prompts are saved as drafts only you can see.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 560 }}>
            {TRY_SAYING.map((t) => <CopyLine key={t} text={t} label={`Copy: ${t}`} />)}
          </div>
          <p style={{ ...small, margin: "14px 0 8px" }}>
            The last one runs a prompt you sent from Arceo with Send to… → My AI app. Check it works:
          </p>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }} role="status" aria-live="polite">
            <Button variant="secondary" icon={<Send size={14} />} disabled={!mineActive.length || test.phase === "waiting"}
              onClick={() => void runTest()}>
              {test.phase === "idle" ? "Send a test" : "Send another test"}
            </Button>
            {!mineActive.length && <span style={small}>Connect an app first.</span>}
            {test.phase === "waiting" && <span style={small}>Sent. Now say “{CONNECTED_SAY}” in your AI app…</span>}
            {test.phase === "got-it" && (
              <span style={{ fontSize: "var(--fs-small)", color: "var(--ink-800)", display: "inline-flex", gap: 6, alignItems: "center" }}>
                <Check size={15} aria-hidden /> {test.earlier ? "Your app picked up a prompt you sent earlier. You're connected." : "Your app got it. You're connected."}
              </span>
            )}
            {test.phase === "timed-out" && <span style={small}>Nothing yet. Check the steps above, then try again.</span>}
          </div>
        </section>

        {/* Connected apps */}
        <section style={CARD} aria-labelledby="connect-list">
          <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between", flexWrap: "wrap", marginBottom: 10 }}>
            <h2 id="connect-list" style={{ ...EYEBROW, margin: 0 }}>Connected apps</h2>
            {isAdmin && (
              <SegControl options={[{ value: "me", label: "Just me" }, { value: "all", label: "Everyone" }] as const}
                value={everyone ? "all" : "me"} onChange={(v) => { setRows(null); setEveryone(v === "all") }} />
            )}
          </div>
          {loadError ? <ErrorState message={loadError} onRetry={load} /> : rows === null ? (
            <div className="skeleton" style={{ height: 40 }} aria-busy="true" />
          ) : active.length === 0 ? (
            <p style={{ ...small, margin: 0 }}>{everyone ? "Nobody in your workspace has connected an app yet." : "None yet."}</p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
              {active.map((c) => (
                <li key={c.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "10px 0", borderTop: "1px solid var(--line-soft)" }}>
                  <Plug size={15} style={{ color: "var(--ink-500)", flexShrink: 0 }} aria-hidden />
                  <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: "var(--fs-body)", overflowWrap: "anywhere" }}>
                      {c.name}{everyone && c.person ? <span style={{ fontWeight: 400, color: "var(--ink-500)" }}> · {c.mine ? "you" : c.person}</span> : null}
                    </div>
                    <div style={{ fontSize: "var(--fs-micro)", color: "var(--ink-500)", marginTop: 2 }}>
                      {c.kind === "key" ? "Key" : "Signed in"} · connected {timeAgo(c.created_at)} · {c.last_used_at ? `last used ${timeAgo(c.last_used_at)}` : "not used yet"}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => void turnOff(c)}>
                    {confirmOff === c.id ? "Click again to disconnect" : "Disconnect"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
