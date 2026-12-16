/**
 * Groups inside a company (backend prompts/team_router.py, "groups" section;
 * migration 0023). An admin makes groups and picks who's in them; a prompt
 * shared with a group shows only to its members, its author and admins.
 *
 * GET /api/team/groups answers for whoever asks: an admin gets every group,
 * anyone else only the groups they're in (with who else is in them).
 */

import { useCallback, useEffect, useState } from "react"
import { apiFetch } from "@/lib/api"

export interface GroupMember { id: string; name: string; is_self: boolean }

export interface Group {
  id: string
  name: string
  created_at: string
  members: GroupMember[]
  /** Prompts shared with this group right now. */
  prompt_count: number
  /** Whether the viewer is in it (admins also get groups they aren't in). */
  mine: boolean
}

export const listGroups = () => apiFetch<{ groups: Group[]; is_admin: boolean }>("/api/team/groups")

export const createGroup = (name: string) =>
  apiFetch<Group>("/api/team/groups", { method: "POST", body: JSON.stringify({ name }) })

export const renameGroup = (id: string, name: string) =>
  apiFetch<Group>(`/api/team/groups/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name }) })

/** Replaces the whole member list with exactly these people. */
export const setGroupMembers = (id: string, userIds: string[]) =>
  apiFetch<Group>(`/api/team/groups/${encodeURIComponent(id)}/members`, { method: "PUT", body: JSON.stringify({ user_ids: userIds }) })

/** Its prompts go back to their authors' drafts; the response says how many. */
export const deleteGroup = (id: string) =>
  apiFetch<{ deleted: string; prompts_unshared: number }>(`/api/team/groups/${encodeURIComponent(id)}`, { method: "DELETE" })

/** "you", "you and Bob", "you, Bob and 2 more". */
export function peopleLine(members: GroupMember[], max = 3): string {
  const names = [...members].sort((a, b) => Number(b.is_self) - Number(a.is_self)).map((m) => (m.is_self ? "you" : m.name))
  if (names.length === 0) return "nobody yet"
  if (names.length <= max) return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
  return `${names.slice(0, max).join(", ")} and ${names.length - max} more`
}

/**
 * The groups the viewer can see, for the library, a prompt's share buttons and
 * its "Shared with ..." line. null while loading; an empty list if the request
 * fails (a page must still work without groups).
 */
export function useGroups(): { groups: Group[] | null; isAdmin: boolean; reload: () => void } {
  const [state, setState] = useState<{ groups: Group[] | null; isAdmin: boolean }>({ groups: null, isAdmin: false })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    listGroups()
      .then((r) => { if (live) setState({ groups: r.groups, isAdmin: r.is_admin }) })
      .catch(() => { if (live) setState({ groups: [], isAdmin: false }) })
    return () => { live = false }
  }, [tick])
  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { ...state, reload }
}
