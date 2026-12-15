/**
 * On-screen walkthroughs for Arceo Prompts: one short tour per page, pointing at
 * the real buttons, in words a first-time user (or a child) can follow.
 *
 * - Each page's tour runs by itself the first time a person opens that page.
 * - "Show me how" in the top bar runs the current page's tour again, any time.
 *
 * Steps point at `data-tour="..."` hooks on the page. A hook that isn't on screen
 * (the sidebar on a phone) shows its step in the middle of the screen instead;
 * a step about something that isn't there at all (no prompts yet, a viewer who
 * can't add one) is left out. driver.js draws the spotlight; the boxes are
 * styled in index.css under "Walkthrough".
 */
import { useEffect, useRef } from "react"
import { driver, type DriveStep } from "driver.js"
import "driver.js/dist/driver.css"
import { getUser } from "@/lib/api"

export type WalkPage = "library" | "prompt" | "write" | "connect" | "team"

export interface WalkStep {
  /** The `data-tour` hook it points at; none = a message in the middle. */
  target?: string
  /** When the hook isn't visible: show the step in the middle, or leave it out. */
  missing?: "center" | "skip"
  title: string
  body: string
}

export const WALKTHROUGHS: Record<WalkPage, WalkStep[]> = {
  library: [
    { title: "Your team's prompts", body: "Ready-made asks for your AI." },
    { target: "search", missing: "skip", title: "Find one", body: "Search by task." },
    { target: "use", missing: "skip", title: "Use it", body: "Add your context. Send." },
    { target: "new-prompt", missing: "skip", title: "Add your own", body: "Save it once. Your team reuses it." },
    { target: "get-started", missing: "skip", title: "Get set up", body: "Three steps. They tick off." },
    { target: "help", missing: "center", title: "Stuck?", body: "Show me how replays this." },
  ],
  prompt: [
    { target: "blanks", missing: "skip", title: "Add your context", body: "Fill each box." },
    { target: "send", missing: "skip", title: "Send it", body: "Pick your AI. Done." },
    { target: "preview", missing: "skip", title: "Check it first", body: "See the full message." },
    { target: "owner", missing: "skip", title: "Edit or share", body: "Or delete it." },
  ],
  write: [
    { target: "name", missing: "skip", title: "Name it", body: "Short and findable." },
    { target: "body", missing: "skip", title: "Write the ask", body: "Or paste one you use." },
    { target: "add-blank", missing: "skip", title: "Add a blank", body: "For words that change each time." },
    { target: "save", missing: "skip", title: "Save it", body: "Private until you share." },
  ],
  connect: [
    { target: "address", missing: "skip", title: "Copy this", body: "Your team's address." },
    { target: "apps", missing: "skip", title: "Pick your app", body: "Follow the steps. Press Allow." },
    { target: "try", missing: "skip", title: "Try it", body: "Ask your AI for a prompt." },
  ],
  team: [
    { target: "invite", missing: "skip", title: "Invite people", body: "Make a link. Send it." },
    { target: "people", missing: "skip", title: "Your team", body: "Locked out? Send a reset link." },
  ],
}

const KEY = (page: WalkPage, userId: string) => `arceo.walk.${page}.${userId}`

function safeStorage(): Storage | undefined {
  try { return typeof localStorage === "undefined" ? undefined : localStorage } catch { return undefined }
}

export function walkSeen(page: WalkPage, userId: string | undefined, store: Pick<Storage, "getItem"> | undefined = safeStorage()): boolean {
  if (!userId || !store) return true          // no one to remember it for: don't nag
  try { return store.getItem(KEY(page, userId)) === "1" } catch { return true }
}

export function markWalkSeen(page: WalkPage, userId: string | undefined, store: Pick<Storage, "setItem"> | undefined = safeStorage()): void {
  if (!userId || !store) return
  try { store.setItem(KEY(page, userId), "1") } catch { /* private mode: it just shows again next time */ }
}

/** The steps to show, given which hooks are on screen right now. */
export function planWalk(page: WalkPage, visible: (target: string) => Element | null): { step: WalkStep; el: Element | null }[] {
  const out: { step: WalkStep; el: Element | null }[] = []
  for (const step of WALKTHROUGHS[page]) {
    const el = step.target ? visible(step.target) : null
    if (step.target && !el && step.missing === "skip") continue
    out.push({ step, el })
  }
  return out
}

function visibleTarget(t: string): Element | null {
  const el = document.querySelector(`[data-tour="${t}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? el : null
}

let active: ReturnType<typeof driver> | null = null

/** Run a page's walkthrough now. `onFinish` runs on the last step's button, not on Skip. */
export function runWalkthrough(page: WalkPage, { onFinish, doneLabel = "Got it" }: { onFinish?: () => void; doneLabel?: string } = {}): void {
  if (active?.isActive()) active.destroy()
  const plan = planWalk(page, visibleTarget)
  if (!plan.length) return
  const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
  let finished = false

  const steps: DriveStep[] = plan.map(({ step, el }) => ({
    element: el ?? undefined,
    popover: {
      title: step.title,
      description: step.body,
      ...(el ? { side: "bottom" as const, align: "start" as const } : {}),
    },
  }))

  const d = driver({
    steps,
    animate: !reduce,
    smoothScroll: !reduce,
    allowClose: true,
    allowKeyboardControl: true,
    showProgress: plan.length > 1,
    progressText: "{{current}} of {{total}}",
    showButtons: ["next", "previous", "close"],
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: doneLabel,
    popoverClass: "arceo-tour",
    overlayColor: "#09090B",
    overlayOpacity: 0.5,
    stagePadding: 6,
    stageRadius: 10,
    // A look-only tour: clicks on the highlighted button don't fire mid-step.
    disableActiveInteraction: true,
    onPopoverRender: (popover, { state }) => {
      if (!d.isLastStep()) {
        const skip = document.createElement("button")
        skip.type = "button"
        skip.className = "arceo-tour-skip"
        skip.textContent = "Skip"
        skip.addEventListener("click", () => d.destroy())
        popover.footer.prepend(skip)
      }
      popover.closeButton.setAttribute("aria-label", "Close")
      popover.wrapper.setAttribute("role", "dialog")
      popover.wrapper.setAttribute("aria-label", plan[state.activeIndex ?? 0]?.step.title ?? "Show me how")
      requestAnimationFrame(() => popover.nextButton.focus())
    },
    onNextClick: () => {
      if (d.isLastStep()) { finished = true; d.destroy(); return }
      d.moveNext()
    },
    onDestroyed: () => { active = null; if (finished) onFinish?.() },
  })

  active = d
  markWalkSeen(page, getUser()?.id)
  d.drive()
}

const SHOW_ME_HOW = "arceo:show-me-how"

/** The top bar's "Show me how": asks whichever page is open to run its walkthrough. */
export function showMeHow(): void {
  window.dispatchEvent(new Event(SHOW_ME_HOW))
}

/**
 * Give a page its walkthrough: it runs by itself the first time (once `ready`,
 * so the buttons it points at are on screen) and again from "Show me how".
 */
export function useWalkthrough(page: WalkPage, { ready = true, doneLabel, onFinish }: { ready?: boolean; doneLabel?: string; onFinish?: () => void } = {}): () => void {
  const opts = useRef({ doneLabel, onFinish })
  opts.current = { doneLabel, onFinish }
  const run = useRef(() => runWalkthrough(page, opts.current))
  run.current = () => runWalkthrough(page, opts.current)

  useEffect(() => {
    const onAsk = () => run.current()
    window.addEventListener(SHOW_ME_HOW, onAsk)
    return () => window.removeEventListener(SHOW_ME_HOW, onAsk)
  }, [])

  useEffect(() => {
    if (!ready || walkSeen(page, getUser()?.id)) return
    const t = setTimeout(() => run.current(), 450)   // let the page lay out first
    return () => clearTimeout(t)
  }, [page, ready])

  useEffect(() => () => { if (active?.isActive()) active.destroy() }, [])
  return () => run.current()
}
