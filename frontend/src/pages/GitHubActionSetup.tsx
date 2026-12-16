/**
 * /github-action: the free GitHub Action, set up step by step. The website's
 * "Install it" lands here (through sign-in or sign-up, see ProtectedRoute).
 *
 * Four steps: pick the repo, add the workflow file (GitHub opens with it typed
 * in), open a pull request, read Arceo's comment. For a public repo the page
 * asks GitHub itself (lib/githubPublic.ts) and ticks each step, re-checking
 * when the person comes back to this tab. For a private repo GitHub won't say,
 * so the person ticks them. Progress is kept per browser, not on the server.
 */

import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Check, Copy, ExternalLink, RefreshCw } from "lucide-react"
import { OUTLINE, SimpleHeader, StepCard } from "@/components/prompts/simple"
import { FIELD, Label, PAGE_PAD } from "@/components/prompts/ui"
import { toast } from "@/components/shared/Toast"
import { Button } from "@/components/ui/Button"
import { copyText } from "@/lib/agentTargets"
import {
  WORKFLOW_PATH, WORKFLOW_YAML, actionsUrl, compareUrl, newWorkflowUrl, parseRepo, pullsUrl, repoSlug, type Repo,
} from "@/lib/githubAction"
import { hasWorkflow, latestRun, lookUpRepo, type Run } from "@/lib/githubPublic"

const STORE = "arceo.githubAction"

interface Saved {
  repo: string
  branch: string
  /** Ticked by hand (a private repo, or GitHub couldn't be asked). */
  added?: boolean
  opened?: boolean
  read?: boolean
}

function load(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "null") as Saved | null
    return v && typeof v.repo === "string" && parseRepo(v.repo) ? v : null
  } catch {
    return null
  }
}

function save(v: Saved | null): void {
  try {
    if (v) localStorage.setItem(STORE, JSON.stringify(v))
    else localStorage.removeItem(STORE)
  } catch { /* private mode: progress just isn't kept */ }
}

const SMALL: React.CSSProperties = { fontSize: "var(--fs-small)", color: "var(--ink-500)", lineHeight: 1.5, margin: 0 }
const ROW: React.CSSProperties = { display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }

/** A link that opens GitHub in a new tab, drawn as one of the app's buttons. */
function GitHubButton({ href, children, primary }: { href: string; children: React.ReactNode; primary?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className={`btn ${primary ? "btn--primary" : ""}`}
      style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6, ...(primary ? {} : OUTLINE) }}>
      {children} <ExternalLink size={14} aria-hidden />
    </a>
  )
}

/** One line of status under a step: a tick when done, plain grey text when not. */
function Status({ ok, children }: { ok?: boolean; children: React.ReactNode }) {
  return (
    <p role="status" style={{ ...SMALL, display: "flex", gap: 6, alignItems: "center", color: ok ? "var(--ink-900)" : "var(--ink-500)", marginTop: 12 }}>
      {ok && <Check size={15} aria-hidden style={{ color: "var(--safe, #15803d)" }} />}
      <span>{children}</span>
    </p>
  )
}

function CopyFile() {
  const [done, setDone] = useState(false)
  return (
    <div style={{ position: "relative", marginTop: 10 }}>
      <pre style={{
        margin: 0, padding: "10px 12px", paddingRight: 92, background: "var(--paper-2)", border: "1px solid var(--line)",
        borderRadius: "var(--radius-md)", fontFamily: "var(--font-mono)", fontSize: "var(--fs-small)", lineHeight: 1.5,
        color: "var(--ink-800)", whiteSpace: "pre", overflow: "auto",
      }}>
        {WORKFLOW_YAML}
      </pre>
      <div style={{ position: "absolute", top: 6, right: 6 }}>
        <Button size="sm" variant="secondary" aria-label="Copy the workflow file" icon={done ? <Check size={13} /> : <Copy size={13} />}
          onClick={() => {
            void copyText(WORKFLOW_YAML).then((ok) => {
              if (ok) { setDone(true); window.setTimeout(() => setDone(false), 1600) } else toast("Couldn't copy. Copy it by hand.", "error")
            })
          }}>
          {done ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  )
}

function runWords(run: Run): string {
  if (run.status !== "completed") return "Running now."
  switch (run.conclusion) {
    case "success": return "It ran and passed."
    case "failure": return "It ran and failed. Open the run to see why: Arceo found something, or the setup needs a fix."
    case "cancelled": return "The last run was cancelled."
    default: return `The last run finished (${run.conclusion ?? "no result"}).`
  }
}

export default function GitHubActionSetup() {
  const [saved, setSaved] = useState<Saved | null>(load)
  const [draft, setDraft] = useState("")
  const [draftError, setDraftError] = useState<string | null>(null)
  // What GitHub told us. null = not asked yet or couldn't say.
  const [visibility, setVisibility] = useState<"checking" | "public" | "hidden" | "unknown">("checking")
  const [fileFound, setFileFound] = useState<boolean | null>(null)
  const [run, setRun] = useState<Run | "none" | null>(null)
  const [checking, setChecking] = useState(false)

  const repo: Repo | null = saved ? parseRepo(saved.repo) : null

  const update = useCallback((patch: Partial<Saved> | null) => {
    setSaved((prev) => {
      const next = patch === null ? null : ({ ...(prev as Saved), ...patch })
      save(next)
      return next
    })
  }, [])

  // Find out whether GitHub will show us this repo, and its default branch.
  useEffect(() => {
    if (!repo) return
    let live = true
    setVisibility("checking"); setFileFound(null); setRun(null)
    void lookUpRepo(repo).then((r) => {
      if (!live) return
      if (!r) { setVisibility("unknown"); return }
      setVisibility(r.kind)
      if (r.kind === "public" && !saved?.branch) update({ branch: r.defaultBranch })
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.repo])

  const branch = saved?.branch || "main"

  // Ask GitHub how far along this repo is. Only for public repos, and only the
  // question the next step needs (GitHub allows ~60 of these an hour).
  const check = useCallback(async () => {
    if (!repo || visibility !== "public") return
    setChecking(true)
    try {
      const found = await hasWorkflow(repo, branch)
      setFileFound(found)
      // Ticked by hand counts too: the file may sit on another branch or in an unmerged pull request.
      if (found || saved?.added) setRun(await latestRun(repo))
    } finally {
      setChecking(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.repo, saved?.added, branch, visibility])

  useEffect(() => { void check() }, [check])

  // Coming back from the GitHub tab is the moment something has changed.
  useEffect(() => {
    const again = () => { if (!document.hidden) void check() }
    window.addEventListener("focus", again)
    document.addEventListener("visibilitychange", again)
    return () => { window.removeEventListener("focus", again); document.removeEventListener("visibilitychange", again) }
  }, [check])

  const isPublic = visibility === "public"
  const hasRun = run !== null && run !== "none"
  const step1 = !!repo
  const step2 = step1 && (fileFound === true || !!saved?.added)
  const step3 = step2 && (hasRun || !!saved?.opened)
  const step4 = step3 && ((hasRun && run.status === "completed") || !!saved?.read)

  function pickRepo(e: React.FormEvent) {
    e.preventDefault()
    const r = parseRepo(draft)
    if (!r) { setDraftError("That doesn't look like a GitHub repo. Try owner/repo, or paste its link."); return }
    setDraftError(null)
    const next: Saved = { repo: repoSlug(r), branch: "" }
    save(next); setSaved(next)
  }

  const later = (on: boolean): React.CSSProperties => (on ? {} : { opacity: 0.55 })

  return (
    <div style={{ padding: PAGE_PAD, maxWidth: 920 }}>
      <SimpleHeader
        title="Set up the GitHub check"
        line="Arceo checks every AI agent in every pull request, for free. Four steps, about two minutes."
      />

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <StepCard n={1} done={step1} title="Pick your repo" hint={step1 ? undefined : "The GitHub repo with your AI agents in it."}>
          {repo ? (
            <>
              <div style={ROW}>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 15, color: "var(--ink-900)", fontWeight: 600 }}>{repoSlug(repo)}</span>
                <button type="button" onClick={() => { update(null); setDraft(repoSlug(repo)) }}
                  style={{ border: 0, background: "none", padding: 0, cursor: "pointer", color: "var(--ink-500)", fontSize: "var(--fs-small)", textDecoration: "underline" }}>
                  Change
                </button>
              </div>
              {visibility === "checking" && <Status>Looking it up on GitHub…</Status>}
              {isPublic && <Status ok>Public repo. Arceo will tick each step for you.</Status>}
              {(visibility === "hidden" || visibility === "unknown") && (
                <>
                  <Status>
                    {visibility === "hidden"
                      ? "Private, or not found. That's fine: tick each step when you've done it."
                      : "GitHub didn't answer just now. Tick each step when you've done it."}
                  </Status>
                  <div style={{ marginTop: 10, maxWidth: 260 }}>
                    <Label htmlFor="gha-branch">Main branch</Label>
                    <input id="gha-branch" style={{ ...FIELD, height: 38 }} value={saved?.branch || ""} placeholder="main"
                      onChange={(e) => update({ branch: e.target.value.trim() })} />
                  </div>
                </>
              )}
            </>
          ) : (
            <form onSubmit={pickRepo} style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", maxWidth: 560 }}>
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <Label htmlFor="gha-repo">Repo</Label>
                <input id="gha-repo" autoFocus style={{ ...FIELD, height: 42 }} placeholder="owner/repo, or paste its GitHub link"
                  value={draft} onChange={(e) => { setDraft(e.target.value); setDraftError(null) }} />
              </div>
              <Button type="submit" size="lg">Next</Button>
              {draftError && <p role="alert" style={{ ...SMALL, color: "var(--critical)", flexBasis: "100%" }}>{draftError}</p>}
            </form>
          )}
        </StepCard>

        <div style={later(step1)}>
          <StepCard n={2} done={step2} title="Add the check" hint="One file, already written. Nothing to set up on GitHub.">
            {repo && (
              <>
                <div style={ROW}>
                  <GitHubButton primary href={newWorkflowUrl(repo, branch)}>Add the file on GitHub</GitHubButton>
                </div>
                <p style={{ ...SMALL, marginTop: 10 }}>
                  GitHub opens with <code>{WORKFLOW_PATH}</code> filled in. Click <b>Commit changes</b>. If your repo needs a pull
                  request for every change, open one and merge it.
                </p>
                {isPublic && fileFound === true && <Status ok>Found it on {branch}.</Status>}
                {isPublic && fileFound === false && !saved?.added && <Status>Not on {branch} yet.</Status>}
                {!step2 && (
                  // The manual tick is always there: a private repo, a renamed file, or a
                  // pull request that isn't merged yet must never leave someone stuck.
                  <div style={{ ...ROW, marginTop: 12 }}>
                    {isPublic && (
                      <Button size="sm" variant="ghost" loading={checking} icon={<RefreshCw size={13} />} onClick={() => void check()}>
                        Check again
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => update({ added: true })}>I added it</Button>
                  </div>
                )}
                <details style={{ marginTop: 12 }}>
                  <summary style={{ ...SMALL, cursor: "pointer" }}>Or copy the file</summary>
                  <CopyFile />
                </details>
              </>
            )}
          </StepCard>
        </div>

        <div style={later(step2)}>
          <StepCard n={3} done={step3} title="Open a pull request"
            hint="The check runs on every pull request and reads the files that use an AI SDK, like anthropic or openai.">
            {repo && step2 && (
              <>
                <div style={ROW}>
                  <GitHubButton primary={!step3} href={compareUrl(repo)}>Open a pull request</GitHubButton>
                </div>
                <p style={{ ...SMALL, marginTop: 10 }}>
                  A pull request that doesn't change an AI agent still runs, and passes with &ldquo;no agent code in this diff&rdquo;.
                </p>
                {isPublic && run === "none" && <Status>Waiting for the first run.</Status>}
                {isPublic && hasRun && (
                  <Status ok={run.status === "completed"}>
                    {runWords(run)}{" "}
                    <a href={run.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>See the run</a>
                  </Status>
                )}
                {!step3 && (
                  <div style={{ ...ROW, marginTop: 12 }}>
                    {isPublic && (
                      <Button size="sm" variant="ghost" loading={checking} icon={<RefreshCw size={13} />} onClick={() => void check()}>
                        Check again
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => update({ opened: true })}>I opened one</Button>
                  </div>
                )}
              </>
            )}
          </StepCard>
        </div>

        <div style={later(step3)}>
          <StepCard n={4} done={step4} title="Read the report"
            hint="Arceo comments on the pull request with each agent's blast radius and any dangerous chains. It takes about a minute.">
            {repo && step3 && (
              <>
                <div style={ROW}>
                  <GitHubButton primary={!step4} href={pullsUrl(repo)}>See your pull requests</GitHubButton>
                  {!step4 && (
                    <Button size="sm" variant="secondary" onClick={() => update({ read: true })}>I see it</Button>
                  )}
                </div>
                <div style={{ marginTop: 14 }}>
                  <p style={{ ...SMALL, fontWeight: 600, color: "var(--ink-700)" }}>No comment?</p>
                  <ul style={{ ...SMALL, margin: "4px 0 0", paddingLeft: 18 }}>
                    <li>
                      <a href={actionsUrl(repo)} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>Open the runs</a>.
                      If one mentions <code>id-token: write</code>, the file was changed. Add it again from step 2.
                    </li>
                    <li>A run that says the scan didn&apos;t run: pull requests from forks can&apos;t use it, or today&apos;s free limit was reached.</li>
                  </ul>
                </div>
              </>
            )}
          </StepCard>
        </div>

        {step4 && (
          <section role="status" style={{ padding: "18px 22px", borderRadius: 10, background: "var(--safe-bg, #f0fdf4)", border: "1px solid var(--safe-line, #bbf7d0)" }}>
            <p style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "var(--ink-900)" }}>You&apos;re set.</p>
            <p style={{ ...SMALL, marginTop: 4 }}>
              Every pull request to {repo ? repoSlug(repo) : "your repo"} is checked from now on. <Link to="/" style={{ color: "inherit" }}>Back to Home</Link>
            </p>
          </section>
        )}
      </div>
    </div>
  )
}
