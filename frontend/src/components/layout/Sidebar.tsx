/**
 * Left navigation rail — ported from the Stitch canvas.
 *
 * Stitch's rail: 240px of `neutral-sunken` (#F7F7F5) against a tinted page,
 * a square brand tile beside an `ARCEO` wordmark set in the display mono,
 * uppercase eyebrow group headers, and — the move that reads loudest at a
 * glance — an active item filled with `primary-container` (#0e3c90) rather
 * than the faint grey wash it had before.
 *
 * Classes use Stitch's own token names (registered in index.css `@theme`) so
 * this file stays diffable against the canvas markup.
 *
 * Kept beyond the canvas, because they are real behaviour and not styling:
 * the collapse toggle, the polled pending-approvals badge, org name, sign-out.
 */

import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutGrid,
  ShieldCheck,
  Clock,
  Banknote,
  FlaskConical,
  GitBranch,
  GitCompare,
  Settings as SettingsIcon,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  ChevronRight,
  Home,
  Layers,
  Plug,
  Plus,
  Users,
  GitPullRequest,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import LogoMark, { ArceoWordmark } from "@/components/shared/LogoMark";
import { apiFetch, isLoggedIn, getUser, logout } from "@/lib/api";
import { deriveOrgName } from "@/lib/orgName";
import { useSidebarStore } from "@/store/sidebar";
import { usePromptsMode, useWorkspaceStore } from "@/store/workspace";

const MORE = "More tools";

interface NavItem {
  id: string;
  label: string;
  to: string;
  Icon: LucideIcon;
  badge?: number;
  group: string | null;
}

// deriveOrgName (with its demo-session / consumer-domain rules) lives in
// @/lib/orgName so the CFO PDF exports print the same org name as the chrome.

export default function Sidebar({ drawer = false }: { drawer?: boolean }): React.ReactElement {
  const [pendingCount, setPendingCount] = useState(0);
  const { pathname } = useLocation();
  // In the phone drawer the rail is always full width: collapsing makes no sense there.
  const storedCollapsed = useSidebarStore((s) => s.collapsed);
  const collapsed = drawer ? false : storedCollapsed;
  const toggle = useSidebarStore((s) => s.toggle);
  const setMobileOpen = useSidebarStore((s) => s.setMobileOpen);
  const user = getUser() as { email?: string } | null;
  // The name the admin set on the Team page; the email domain until it loads.
  const company = useWorkspaceStore((s) => s.company);
  const loadWorkspace = useWorkspaceStore((s) => s.load);
  useEffect(() => { if (company === null && isLoggedIn()) void loadWorkspace(); }, [company, loadWorkspace]);
  const orgName = company || deriveOrgName(user?.email);
  const initial = (user?.email?.[0] ?? "A").toUpperCase();
  // The simple Prompts app shows only what a Prompts customer uses.
  const prompts = usePromptsMode();
  const role = getUser()?.role;
  const roleLabel = role === "admin" ? "Admin" : role === "editor" ? "Editor" : role === "viewer" ? "Viewer" : null;

  useEffect(() => {
    if (!isLoggedIn() || prompts) return;

    async function fetchPending() {
      if (document.hidden) return;
      try {
        // skipLogoutOn401: a background poll must never yank the user to /login
        // mid-task just because the token lapsed.
        const data = await apiFetch<{ approvals?: { status: string }[] }>(
          "/api/approvals", { skipLogoutOn401: true }
        );
        const items = data?.approvals ?? [];
        // Backend status is PENDING_APPROVAL — the old "PENDING" filter kept the
        // badge permanently at 0.
        setPendingCount(items.filter((a) => a.status === "PENDING_APPROVAL").length);
      } catch {
        /* silent by design — a badge is not worth an error surface */
      }
    }

    fetchPending();
    const interval = setInterval(fetchPending, 30_000);
    const onVisible = () => { if (!document.hidden) fetchPending(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Prompts app: four big plain items and nothing else.
  const promptsItems: NavItem[] = [
    { id: "prompts", label: "Prompts", to: "/prompts", Icon: ScrollText, group: null },
    ...(role !== "viewer" ? [{ id: "prompt-new", label: "Add a prompt", to: "/prompts/new", Icon: Plus, group: null } as NavItem] : []),
    { id: "prompt-connect", label: "Connect your AI", to: "/prompts/connect", Icon: Plug, group: null },
    ...(role === "admin" ? [{ id: "prompt-team", label: "Your team", to: "/prompts/team", Icon: Users, group: null } as NavItem] : []),
  ];
  // Three areas, each named for the job it does, in words that need no
  // background in software. Builder tools sit under "More tools", closed by default.
  const navItems: NavItem[] = prompts ? promptsItems : [
    { id: "home",      label: "Home",                to: "/",                 Icon: Home,         group: null },
    { id: "prompts",   label: "Prompt library",      to: "/prompts",          Icon: ScrollText,   group: "Prompts" },
    { id: "prompt-workflows", label: "Multi-step prompts", to: "/prompt-workflows", Icon: Layers, group: "Prompts" },
    { id: "prompt-connect", label: "Connect an AI app", to: "/prompts/connect", Icon: Plug,       group: "Prompts" },
    // Admins: who's on the team, invite links, sharing outside the company.
    ...(getUser()?.role === "admin" ? [{ id: "prompt-team", label: "Your team", to: "/prompts/team", Icon: Users, group: "Prompts" } as NavItem] : []),
    { id: "approvals", label: "Waiting for your OK", to: "/approvals",        Icon: ShieldCheck,  group: "Security", badge: pendingCount > 0 ? pendingCount : undefined },
    { id: "agents",    label: "Your AI tools",       to: "/agents",           Icon: LayoutGrid,   group: "Security" },
    { id: "history",   label: "Activity log",        to: "/history",          Icon: Clock,        group: "Security" },
    { id: "github-action", label: "GitHub check",    to: "/github-action",    Icon: GitPullRequest, group: "Security" },
    { id: "spend",     label: "Spending",            to: "/spend",            Icon: Banknote,     group: "Cost" },
    { id: "sandbox",   label: "Test runs",           to: "/sandbox",          Icon: FlaskConical, group: MORE },
    { id: "workflows", label: "Workflows",           to: "/workflows",        Icon: GitBranch,    group: MORE },
    { id: "compare",   label: "Rule changes",        to: "/compare",          Icon: GitCompare,   group: MORE },
  ];
  const onMoreTool = navItems.some((i) => i.group === MORE && pathname.startsWith(i.to));
  const [moreOpen, setMoreOpen] = useState(onMoreTool);
  useEffect(() => { if (onMoreTool) setMoreOpen(true); }, [onMoreTool]);

  const groups: { name: string | null; items: NavItem[] }[] = [];
  for (const item of navItems) {
    const existing = groups.find((g) => g.name === item.group);
    if (existing) existing.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    [
      "flex items-center rounded-lg text-body transition-colors no-underline",
      collapsed ? "justify-center px-0 py-2.5" : "px-4 py-2.5",
      isActive
        ? "bg-rail-active text-on-rail-active font-semibold"
        : "text-rail-secondary font-normal hover:bg-rail-hover hover:text-rail-primary",
    ].join(" ");

  const toggleBtn = (
    <button
      type="button"
      onClick={toggle}
      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      className="flex items-center justify-center p-1.5 rounded-lg bg-transparent border-0 cursor-pointer text-rail-muted hover:text-rail-primary hover:bg-rail-hover transition-colors"
    >
      {collapsed ? <PanelLeftOpen size={17} strokeWidth={1.8} /> : <PanelLeftClose size={17} strokeWidth={1.8} />}
    </button>
  );

  return (
    <aside
      // In the phone drawer, any link tap closes it, including the page you're already on.
      onClickCapture={drawer ? (e) => { if ((e.target as HTMLElement).closest("a")) setMobileOpen(false); } : undefined}
      className="shrink-0 h-screen flex flex-col bg-neutral-sunken font-body transition-[width] duration-200"
      style={{ width: drawer ? "min(280px, 85vw)" : collapsed ? 72 : 240, height: drawer ? "100%" : undefined }}
    >
      {/* Brand */}
      <div className={`flex items-center gap-2 ${collapsed ? "px-3 justify-center" : "px-5"} pt-6 pb-5`}>
        <LogoMark size={30} />
        {!collapsed && (
          <>
            <ArceoWordmark height={13} />
            <div className="flex-1" />
            {!drawer && toggleBtn}
          </>
        )}
      </div>
      {collapsed && <div className="flex justify-center pb-3">{toggleBtn}</div>}

      {/* Sections */}
      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {groups.map((g, gi) => (
          <div key={gi}>
            {g.name && g.name !== MORE && !collapsed && (
              <div className="pt-5 pb-2 px-4 font-eyebrow text-eyebrow text-rail-primary font-semibold uppercase">
                {g.name}
              </div>
            )}
            {g.name === MORE && !collapsed && (
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                aria-expanded={moreOpen}
                className="w-full flex items-center gap-1.5 mt-5 mb-1 px-4 py-1.5 bg-transparent border-0 cursor-pointer font-eyebrow text-eyebrow text-rail-secondary uppercase hover:text-rail-primary"
              >
                <ChevronRight size={13} strokeWidth={2} className="transition-transform" style={{ transform: moreOpen ? "rotate(90deg)" : undefined }} />
                {g.name}
              </button>
            )}
            {g.name && collapsed && <div className="h-px bg-neutral-border mx-2 my-2.5" />}
            {(g.name !== MORE || moreOpen || collapsed) && g.items.map((item) => (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.to === "/"}
                // /prompts/connect and /prompts/team are their own items: don't also light up Library there.
                className={({ isActive }) => linkClass({ isActive: isActive && !(item.id === "prompts" && /^\/prompts\/(connect|team|new)/.test(pathname)) })}
                title={collapsed ? item.label : undefined}
                data-tour={item.id === "prompt-connect" ? "connect" : undefined}
              >
                <span className={`relative flex ${collapsed ? "" : "mr-3"}`}>
                  <item.Icon size={20} strokeWidth={1.7} />
                  {collapsed && item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-error ring-2 ring-neutral-sunken" />
                  )}
                </span>
                {!collapsed && <span className="flex-1">{item.label}</span>}
                {!collapsed && item.badge !== undefined && item.badge > 0 && (
                  <span className="font-monospace-label text-[10px] font-bold rounded-full px-1.5 min-w-[18px] text-center bg-error text-on-error">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </NavLink>
            ))}
          </div>
        ))}

        <div className="mt-6 pt-4 border-t border-neutral-border">
          <NavLink
            to="/settings"
            className={linkClass}
            title={collapsed ? "Settings" : undefined}
          >
            <span className={`flex ${collapsed ? "" : "mr-3"}`}>
              <SettingsIcon size={20} strokeWidth={1.7} />
            </span>
            {!collapsed && <span className="flex-1">Settings</span>}
          </NavLink>
        </div>
      </nav>

      {/* Signed-in user — its own tonal panel, as on the canvas */}
      <div className="p-4 border-t border-neutral-border bg-surface-container-low">
        <div className={`flex items-center gap-3 ${collapsed ? "flex-col" : "px-2"}`}>
          <div
            className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center text-body font-semibold shrink-0"
            title={user?.email ?? ""}
          >
            {initial}
          </div>
          {!collapsed && (
            <div className="flex flex-col min-w-0 flex-1">
              <span className="text-body font-semibold truncate text-rail-primary">{user?.email ?? ""}</span>
              {/* The company, then this account's role in it: "Acme · Admin". */}
              <span className="text-meta text-rail-secondary truncate" title={roleLabel ? `${orgName} · ${roleLabel}` : orgName}>
                {orgName}{roleLabel && <> · {roleLabel}</>}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            title="Sign out"
            className="flex items-center p-1 bg-transparent border-0 cursor-pointer text-rail-muted hover:text-rail-primary transition-colors"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
