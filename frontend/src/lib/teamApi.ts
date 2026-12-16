/**
 * Teams for Prompts (backend/prompts/team_router.py): join links, reset links,
 * the "share outside the company" switch, and starter packs.
 */

import { API_BASE, apiFetch, getToken, logout } from "@/lib/api"
import type { User } from "@/lib/types"

export type LinkRole = "editor" | "viewer"

export interface TeamLink {
  id: string
  kind: "join"
  role: LinkRole
  note: string | null
  created_by: string | null
  created_at: string
  expires_at: string
  use_count: number
  max_uses: number
  state: "active" | "off" | "expired" | "full"
  /** Only emails at this domain can join with it. */
  email_domain?: string | null
  /** Only in the create response: the link can't be shown again. */
  token?: string
}

export interface Member {
  id: string
  email: string
  name: string | null
  role: "admin" | "editor" | "viewer"
  created_at: string
  active: boolean
  is_self: boolean
}

export interface LinkInfo {
  kind: "join" | "reset"
  company: string
  invited_by: string | null
  role: LinkRole | null
  email?: string | null
  email_domain?: string | null
  signed_in_as?: string
  already_member?: boolean
  can_move?: boolean
}

export interface Session { token: string; user: User & { workspace?: "agents" | "prompts" } }

export interface StarterGroup {
  use_case: string
  prompts: { id: string; title: string; description: string | null; cost_summary?: unknown }[]
}

export const joinUrl = (token: string) => `${window.location.origin}/join/${token}`

export const listMembers = () => apiFetch<{ members: Member[] }>("/api/team").then((r) => r.members)
export const removeMember = (id: string) => apiFetch<unknown>(`/api/team/${encodeURIComponent(id)}/revoke`, { method: "POST" })
export const restoreMember = (id: string) => apiFetch<unknown>(`/api/team/${encodeURIComponent(id)}/restore`, { method: "POST" })

export const listLinks = () => apiFetch<{ links: TeamLink[] }>("/api/team/links").then((r) => r.links)
export interface LinkOptions { days?: 7 | 30; maxUses?: 25 | 100 | 250; emailDomain?: string; note?: string }
export const createLink = (role: LinkRole, o: LinkOptions = {}) =>
  apiFetch<TeamLink>("/api/team/links", {
    method: "POST",
    body: JSON.stringify({ role, note: o.note || null, days: o.days ?? 7, max_uses: o.maxUses ?? 25, email_domain: o.emailDomain?.trim() || null }),
  })
export interface EmailInviteResult { sent: number; failed: string[]; skipped: string[]; invalid: string[] }
export const emailInvites = (emails: string[], role: LinkRole, o: { days?: 7 | 30; emailDomain?: string } = {}) =>
  apiFetch<EmailInviteResult>("/api/team/invite-emails", {
    method: "POST",
    body: JSON.stringify({ emails, role, days: o.days ?? 7, email_domain: o.emailDomain?.trim() || null }),
  })
/** Whether the server sends email (forgot password, emailed invites). */
export const emailOn = () => apiFetch<{ on: boolean }>("/api/auth/email", { skipLogoutOn401: true }).then((r) => r.on).catch(() => false)
export const forgotPassword = (email: string) =>
  apiFetch<{ ok: boolean }>("/api/auth/forgot", { method: "POST", skipLogoutOn401: true, body: JSON.stringify({ email }) })
/** Download the company's data (admin). JSON: everything; CSV: the prompts. */
export async function downloadExport(format: "json" | "csv"): Promise<void> {
  const res = await fetch(`${API_BASE}/api/team/export?format=${format}`, { headers: { Authorization: `Bearer ${getToken() ?? ""}` } })
  if (!res.ok) throw new Error(res.status === 403 ? "Admins only." : "Couldn't export. Try again.")
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `arceo-export.${format}`
  const url = URL.createObjectURL(await res.blob())
  const a = Object.assign(document.createElement("a"), { href: url, download: name })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
/** Deletes the company, then signs out (the account is gone with it). */
export const deleteCompany = (confirm: string) =>
  apiFetch<{ deleted: boolean }>("/api/team/company/delete", { method: "POST", body: JSON.stringify({ confirm }) })
    .then(() => logout())
export const setRole = (id: string, role: Member["role"]) =>
  apiFetch<{ id: string; role: Member["role"] }>(`/api/team/${encodeURIComponent(id)}/role`, { method: "PUT", body: JSON.stringify({ role }) })
export const revokeLink = (id: string) =>
  apiFetch<unknown>(`/api/team/links/${encodeURIComponent(id)}/revoke`, { method: "POST" })
export const makeResetLink = (userId: string) =>
  apiFetch<{ token: string; expires_at: string; email: string }>(`/api/team/${encodeURIComponent(userId)}/reset-link`, { method: "POST" })

export const getCompany = () => apiFetch<{ name: string; community: boolean }>("/api/team/company")
export const renameCompany = (name: string) =>
  apiFetch<{ name: string }>("/api/team/company", { method: "PUT", body: JSON.stringify({ name }) })

export const setSharing = (community: boolean) =>
  apiFetch<{ community: boolean; now_team_only: number }>("/api/team/sharing", { method: "PUT", body: JSON.stringify({ community }) })

export const openLink = (token: string) =>
  apiFetch<LinkInfo>(`/api/auth/invite/${encodeURIComponent(token)}`, { skipLogoutOn401: true })
export const redeemLink = (token: string, body: { email?: string; name?: string; password?: string; move?: boolean }) =>
  apiFetch<Session>(`/api/auth/invite/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify(body), skipLogoutOn401: true })

export const listStarters = () => apiFetch<{ groups: StarterGroup[] }>("/api/prompts/starters").then((r) => r.groups)
export const addStarters = (ids: string[]) =>
  apiFetch<{ ids: string[] }>("/api/prompts/starters/add", { method: "POST", body: JSON.stringify({ ids }) }).then((r) => r.ids)
