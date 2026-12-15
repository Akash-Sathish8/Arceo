/**
 * Fixed top bar — ported from the Stitch canvas (every desktop screen carries
 * it): breadcrumb on the left, search + notifications on the right, sitting on
 * a translucent blur over the tinted `surface`.
 *
 * Stitch drew it with a placeholder crumb ("System › Active View") and inert
 * icons. Here the crumb is derived from the route and both controls do real
 * work — search opens the ⌘K palette, the bell routes to Approvals and shows
 * the same pending count the rail badges.
 */

import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Bell, ChevronRight, HelpCircle, Menu, Search } from "lucide-react";
import { showMeHow } from "@/components/prompts/Walkthrough";
import { usePromptsMode } from "@/store/workspace";
import { useIsMobile } from "@/lib/useIsMobile";
import { useSidebarStore } from "@/store/sidebar";
import { apiFetch, isLoggedIn } from "@/lib/api";
import { useCommandPaletteStore } from "@/store/commandPalette";

/** Top-level route → crumb. Deeper crumbs are appended by the route params. */
const SECTION: Record<string, string> = {
  "": "Home",
  agents: "Security",
  agent: "Security",
  approvals: "Security",
  history: "Security",
  executions: "Security",
  audit: "Security",
  spend: "Cost",
  sandbox: "Test runs",
  sweep: "Test runs",
  workflows: "Workflows",
  compare: "Rule changes",
  settings: "Settings",
  prompts: "Prompts",
  join: "Prompts",
  "prompt-workflows": "Prompts",
  "prompt-compare": "Compare",
  p: "Prompts",
  creators: "Creators",
};

const LEAF: Record<string, string> = {
  spend: "Forecast",
  connect: "Connect your AI",
  new: "Add a prompt",
  team: "Your team",
  policies: "Policies",
};

function useCrumbs(): string[] {
  const { pathname } = useLocation();
  const params = useParams();
  const segments = pathname.split("/").filter(Boolean);
  const section = SECTION[segments[0] ?? ""] ?? "Arceo";

  // An id segment is noise in a breadcrumb; the page's own header names the
  // record. Only a trailing view name earns a second crumb.
  const last = segments[segments.length - 1];
  const isId = last !== undefined && Object.values(params).includes(last);
  const leaf = !isId && segments.length > 1 ? LEAF[last ?? ""] : undefined;

  return leaf ? [section, leaf] : [section];
}

export default function TopBar(): React.ReactElement {
  const crumbs = useCrumbs();
  const openPalette = useCommandPaletteStore((s) => s.setOpen);
  const mobile = useIsMobile();
  const openDrawer = useSidebarStore((s) => s.setMobileOpen);
  const [pending, setPending] = useState(0);
  const prompts = usePromptsMode();

  useEffect(() => {
    if (!isLoggedIn() || prompts) return;
    async function poll() {
      if (document.hidden) return;
      try {
        const data = await apiFetch<{ approvals?: { status: string }[] }>(
          "/api/approvals",
          { skipLogoutOn401: true }
        );
        setPending((data?.approvals ?? []).filter((a) => a.status === "PENDING_APPROVAL").length);
      } catch {
        /* a badge is not worth an error surface */
      }
    }
    poll();
    const id = setInterval(poll, 30_000);
    return () => clearInterval(id);
  }, [prompts]);

  return (
    <header className="sticky top-0 z-40 h-16 flex items-center justify-between px-container-padding bg-surface/80 backdrop-blur-xl border-b border-neutral-border">
      {mobile && (
        <button
          type="button"
          onClick={() => openDrawer(true)}
          aria-label="Open navigation"
          className="flex items-center justify-center p-1.5 -ml-1 mr-2 rounded-lg bg-transparent border-0 cursor-pointer text-neutral-secondary hover:text-on-surface"
        >
          <Menu size={20} />
        </button>
      )}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-meta font-meta text-neutral-secondary flex-1 min-w-0">
        {crumbs.map((c, i) => (
          <span key={c} className="flex items-center gap-2">
            {i > 0 && <ChevronRight size={14} strokeWidth={2} />}
            <span className={i === crumbs.length - 1 ? "text-on-surface font-medium" : undefined}>{c}</span>
          </span>
        ))}
      </nav>

      {prompts ? (
        // The simple Prompts app: one big way to get help on any page.
        <button
          type="button"
          data-tour="help"
          onClick={showMeHow}
          className="flex items-center gap-2 h-10 px-4 rounded-full border border-neutral-border bg-surface-container-lowest text-body font-medium text-on-surface cursor-pointer hover:bg-surface-container-high transition-colors"
        >
          <HelpCircle size={18} strokeWidth={1.9} />
          Show me how
        </button>
      ) : (
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => openPalette(true)}
          aria-label="Search (⌘K)"
          title="Search  ⌘K"
          className="p-2 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors bg-transparent border-0 cursor-pointer"
        >
          <Search size={18} strokeWidth={1.8} />
        </button>
        <Link
          to="/approvals"
          aria-label={pending > 0 ? `${pending} approvals waiting` : "Approvals"}
          title={pending > 0 ? `${pending} waiting` : "Approvals"}
          className="p-2 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors relative"
        >
          <Bell size={18} strokeWidth={1.8} />
          {pending > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-error ring-2 ring-surface" />
          )}
        </Link>
      </div>
      )}
    </header>
  );
}
