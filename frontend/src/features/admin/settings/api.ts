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

export type InputType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'file'

export type FieldDef = {
  key: string
  label: string
  input: InputType
  required: boolean
  help: string
  options: string[]
  accept: string[]
  max_mb: number
  multiple: boolean
}

export type ActionDef =
  | { kind: 'update_field'; from: string; zoho_field: string }
  | { kind: 'set_value'; zoho_field: string; value: string }
  | { kind: 'attach_files'; from: string }

/** A request type's form and what it does in Zoho (ADR-0004). */
export type Definition = { fields: FieldDef[]; actions: ActionDef[] }

export type TypeSummary = {
  id: string
  key: string
  name: string
  description: string
  is_builtin: boolean
  is_active: boolean
  current_version: number | null
  has_draft: boolean
  field_count: number
  actions_summary: string
}

export type TypeVersion = {
  version: number
  published_at: string
  published_by: string | null
  field_count: number
  action_count: number
}

export type TypeDetail = TypeSummary & {
  draft: Definition | null
  current_definition: Definition | null
  versions: TypeVersion[]
  token: string
}

export type Problem = {
  code: string
  message: string
  action_index: number | null
  zoho_field: string | null
}
export type ValidationResult = { ok: boolean; problems: Problem[] }

export type LeadField = {
  api_name: string
  label: string
  type: string
  read_only: boolean
  picklist: string[]
}

export type ProposalStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn'
export type ProposalAction = 'update' | 'create' | 'save_draft' | 'publish' | 'activate' | 'deactivate'
export type Person = { id: string; name: string }

export type Proposal = {
  id: string
  entity_type: 'settings' | 'request_type'
  entity_id: string | null
  action: ProposalAction
  summary: string
  status: ProposalStatus
  proposed_by: Person
  proposed_at: string
  reviewed_by: Person | null
  reviewed_at: string | null
  review_note: string | null
}

export type ProposalDetail = Proposal & {
  /** What is proposed (the same shape as the matching save). */
  proposed: Record<string, unknown>
  /** What is live now, or null when it doesn't exist yet. */
  current: Record<string, unknown> | null
  /** True when it changed after the proposal was made, so approving would be refused. */
  stale: boolean
}

export type NewProposal = {
  entity_type: 'settings' | 'request_type'
  action: ProposalAction
  entity_id?: string
  payload?: Record<string, unknown>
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
  types: ['admin', 'request-types'] as const,
  type: (id: string) => ['admin', 'request-types', id] as const,
  leadFields: ['admin', 'zoho', 'lead-fields'] as const,
  proposals: (status: string) => ['admin', 'proposals', status] as const,
  proposal: (id: string) => ['admin', 'proposals', 'one', id] as const,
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

export function useRequestTypes() {
  return useQuery({
    queryKey: keys.types,
    queryFn: () => apiGet<TypeSummary[]>('/admin/request-types'),
  })
}

export function useRequestType(id: string) {
  return useQuery({
    queryKey: keys.type(id),
    queryFn: () => apiGet<TypeDetail>(`/admin/request-types/${id}`),
  })
}

/** The Zoho Lead fields. Fails with a clear message when Zoho can't be reached or isn't connected. */
export function useLeadFields() {
  return useQuery({
    queryKey: keys.leadFields,
    queryFn: () => apiGet<LeadField[]>('/admin/zoho/lead-fields'),
    staleTime: 5 * 60 * 1000,
  })
}

/** Every request-type change reloads the list and the open type. */
function useTypeMutation<T, V>(run: (variables: V) => Promise<T>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.types }),
  })
}

export function useCreateType() {
  return useTypeMutation((body: { key: string; name: string; description: string }) =>
    apiSend<TypeDetail>('POST', '/admin/request-types', body),
  )
}

export function useSaveDraft() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string
      name: string
      description: string
      definition: Definition
      /** The token the editor loaded, so a save over someone else's change is refused. */
      token?: string
    }) => apiSend<TypeDetail>('PUT', `/admin/request-types/${id}/draft`, body),
    // Keep the new token at once, so a quick second save isn't refused for using the old one.
    onSuccess: (saved) => queryClient.setQueryData(keys.type(saved.id), saved),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.types }),
  })
}

export function useValidateType() {
  return useMutation({
    mutationFn: (id: string) => apiSend<ValidationResult>('POST', `/admin/request-types/${id}/validate`),
  })
}

export function usePublishType() {
  return useTypeMutation((id: string) => apiSend<TypeDetail>('POST', `/admin/request-types/${id}/publish`))
}

export function useSetActive() {
  return useTypeMutation(({ id, active }: { id: string; active: boolean }) =>
    apiSend<TypeDetail>('POST', `/admin/request-types/${id}/${active ? 'activate' : 'deactivate'}`),
  )
}

export function useProposals(status: ProposalStatus | 'all') {
  return useQuery({
    queryKey: keys.proposals(status),
    queryFn: () => apiGet<Proposal[]>(`/admin/proposals${status === 'all' ? '' : `?status=${status}`}`),
  })
}

export function useProposal(id: string | null) {
  return useQuery({
    queryKey: keys.proposal(id ?? ''),
    queryFn: () => apiGet<ProposalDetail>(`/admin/proposals/${id}`),
    enabled: id !== null,
  })
}

/** A Team Leader sends a change for approval. Nothing changes until a Main Admin approves it. */
export function useSubmitProposal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (proposal: NewProposal) => apiSend<Proposal>('POST', '/admin/proposals', proposal),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
  })
}

/** Approve (applies the change), reject (with a reason) or withdraw a proposal. */
export function useDecideProposal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      decision,
      reason,
    }: {
      id: string
      decision: 'approve' | 'reject' | 'withdraw'
      reason?: string
    }) =>
      apiSend<Proposal>(
        'POST',
        `/admin/proposals/${id}/${decision}`,
        decision === 'reject' ? { reason } : undefined,
      ),
    // An approval changes the live settings or types too, so everything under admin is reloaded.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin'] }),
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
