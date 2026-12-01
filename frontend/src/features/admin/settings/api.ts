/**
 * The Settings area's calls to the backend (/api/v1/admin/... and /me), as TanStack Query hooks.
 * The shapes below match backend/app/schemas/admin.py. The backend is the source of truth for who
 * may do what: these hooks only fetch and save, and every call is checked again by the server.
 */

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { apiGet, apiSend } from '../../../api/client'

export type Role = 'agent' | 'team_lead' | 'admin'
export type UserStatus = 'pending' | 'active' | 'deactivated'
export type InviteStatus = 'pending' | 'used' | 'expired' | 'revoked'

export type Page<T> = { items: T[]; total: number; page: number; page_size: number }

export type Me = {
  id: string
  name: string
  email: string
  role: Role | null
  role_label: string | null
  status: UserStatus
  permissions: string[]
}

export type AdminUser = {
  id: string
  email: string
  name: string
  role: Role | null
  suggested_role: Role | null
  status: UserStatus
  is_me: boolean
}

export type Invite = {
  id: string
  email: string
  role: Role
  status: InviteStatus
  created_at: string
  expires_at: string
}

export type RoleInfo = {
  key: Role
  label: string
  who: string
  responsibilities: string[]
  permissions: string[]
  user_count: number
}

export type PermissionInfo = { code: string; description: string; allowed_roles: Role[] }
export type RolesOverview = { roles: RoleInfo[]; permissions: PermissionInfo[] }

export type Day = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export type SlaUnit = 'business_days' | 'business_hours'

/** What is saved for SLA and business hours (backend/app/schemas/sla.py). */
export type SettingsValues = {
  sla: { value: number; unit: SlaUnit }
  business_hours: { days: Day[]; start: string; end: string }
  timezone: string
  holidays: string[]
}
export type SettingsData = SettingsValues & {
  is_default: boolean
  updated_at: string | null
  version: string
  time_zones: string[]
}

/** Names for the three roles in dropdowns. The Roles page uses the labels the backend sends. */
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Main Admin',
  team_lead: 'Team Leader',
  agent: 'Agent',
}

/** Everything is fetched in one page: the Settings lists are small. */
const PAGE = 'page_size=200'

export const keys = {
  me: ['me'] as const,
  users: (q: string) => ['admin', 'users', q] as const,
  invites: (q: string) => ['admin', 'invites', q] as const,
  roles: ['admin', 'roles'] as const,
  settings: ['admin', 'settings'] as const,
}

function search(q: string): string {
  return q ? `${PAGE}&q=${encodeURIComponent(q)}` : PAGE
}

/** The signed-in user, read from the server. Refreshed whenever the window regains focus. */
export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => apiGet<Me>('/me') })
}

export function useUsers(q: string) {
  return useQuery({
    queryKey: keys.users(q),
    queryFn: () => apiGet<Page<AdminUser>>(`/admin/users?${search(q)}`),
    placeholderData: keepPreviousData,
  })
}

export function useInvites(q: string) {
  return useQuery({
    queryKey: keys.invites(q),
    queryFn: () => apiGet<Page<Invite>>(`/admin/invites?${search(q)}`),
    placeholderData: keepPreviousData,
  })
}

export function useRoles() {
  return useQuery({
    queryKey: keys.roles,
    queryFn: () => apiGet<RolesOverview>('/admin/roles'),
  })
}

export function useSettings() {
  return useQuery({ queryKey: keys.settings, queryFn: () => apiGet<SettingsData>('/admin/settings') })
}

/** Save SLA and business hours (Main Admin). The settings are loaded again afterwards. */
export function useSaveSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (values: SettingsValues) => apiSend<SettingsData>('PUT', '/admin/settings', values),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.settings }),
  })
}

type UserChange = { role?: Role; status?: 'active' | 'deactivated' }

/** Approve, change a role, enable or disable. Lists and role counts are refreshed afterwards. */
export function useUpdateUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: UserChange }) =>
      apiSend<AdminUser>('PATCH', `/admin/users/${id}`, change),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  })
}

export function useCreateInvite() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (invite: { email: string; role: Role }) => apiSend<Invite>('POST', '/admin/invites', invite),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  })
}

export function useRevokeInvite() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiSend<Invite>('POST', `/admin/invites/${id}/revoke`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  })
}

/** A message for the user from any error: the backend's own plain-language text when it sent one. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}
