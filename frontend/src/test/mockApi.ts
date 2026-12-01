import { vi } from 'vitest'

import type {
  PermissionInfo,
  Role,
  RoleInfo,
  RolesOverview,
  LeadField,
  Proposal,
  ProposalDetail,
  SettingsData,
  TypeDetail,
} from '../features/admin/settings/api'

/**
 * A stand-in backend for tests. Sign-in doesn't exist yet, so the real API answers 401 to every
 * Settings call. These tests check the screens against the answers the backend is documented to
 * give (docs/04-api.md), including its error shape.
 */

export type MockRequest = {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
  headers: Headers
}
export type MockResult = { status?: number; body: unknown }
type Route = MockResult | ((request: MockRequest) => MockResult)

export function apiError(status: number, code: string, message: string, details = {}): MockResult {
  return { status, body: { error: { code, message, details } } }
}

/** Routes are keyed like "GET /admin/users". Change the object between steps to change the answers. */
export function mockApi(
  routes: Record<string, Route>,
  { unknown = 'not_found' }: { unknown?: 'not_found' | 'network_error' } = {},
) {
  const calls: MockRequest[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input), 'http://localhost')
      const request: MockRequest = {
        method: (init.method ?? 'GET').toUpperCase(),
        path: url.pathname.replace(/^\/api\/v1/, ''),
        query: url.searchParams,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
        headers: new Headers(init.headers),
      }
      calls.push(request)
      const route = routes[`${request.method} ${request.path}`]
      if (route === undefined && unknown === 'network_error') throw new TypeError('Failed to fetch')
      const result =
        route === undefined
          ? apiError(404, 'not_found', `No mock for ${request.method} ${request.path}`)
          : typeof route === 'function'
            ? route(request)
            : route
      return new Response(JSON.stringify(result.body), {
        status: result.status ?? 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }),
  )
  return {
    calls,
    callsTo: (method: string, path: string) =>
      calls.filter((call) => call.method === method && call.path === path),
  }
}

// --- What the mock backend says about roles (mirrors the approved matrix in ADR-0006) ----------

export const PERMISSION_DESCRIPTIONS: Record<string, string> = {
  'requests.create': 'Raise a request',
  'requests.view_all': 'See all requests and their details',
  'requests.reply': 'Reply to a request that needs more info, add comments',
  'requests.pick_up': 'Pick up or assign a request',
  'requests.resolve': 'Ask for info, Apply & Complete in Zoho, reject',
  'metrics.view': 'See the Metrics screen',
  'sync_issues.manage': 'See and retry Zoho sync issues',
  'settings.view': 'See request types, SLA and hours in Settings',
  'settings.propose': 'Propose a Settings change for the Main Admin to approve',
  'settings.approve': 'Approve or reject proposed Settings changes',
  'request_types.manage': 'Create, edit, publish and turn off request types directly',
  'sla.manage': 'Change SLA, business hours, time zone and holidays directly',
  'users.manage': 'Settings: users, invites, roles and permissions',
  'audit.view': 'Search the audit log',
}

const AGENT = ['requests.create', 'requests.view_all', 'requests.reply']
export const PERMISSIONS_BY_ROLE: Record<Role, string[]> = {
  agent: AGENT,
  team_lead: [
    ...AGENT,
    'requests.pick_up',
    'requests.resolve',
    'metrics.view',
    'sync_issues.manage',
    'settings.view',
    'settings.propose',
  ],
  admin: [
    'requests.view_all',
    'requests.reply',
    'requests.pick_up',
    'metrics.view',
    'sync_issues.manage',
    'settings.view',
    'settings.approve',
    'request_types.manage',
    'sla.manage',
    'users.manage',
    'audit.view',
  ],
}

const ROLE_LABELS: Record<Role, string> = { agent: 'Agent', team_lead: 'Team Leader', admin: 'Main Admin' }
const NAMES: Record<Role, string> = { agent: 'Priya Nair', team_lead: 'Kim Lo', admin: 'Alex Tan' }

/** The answer to GET /me for a signed-in, active user with this role. */
export function meFor(role: Role): MockResult {
  return {
    body: {
      id: `me-${role}`,
      name: NAMES[role],
      email: `${role}@example.test`,
      role,
      role_label: ROLE_LABELS[role],
      status: 'active',
      permissions: PERMISSIONS_BY_ROLE[role],
    },
  }
}

/** The answer to GET /admin/roles. Pass `counts` to set the user counts. */
export function rolesOverview(counts: Partial<Record<Role, number>> = {}): RolesOverview {
  const order: Role[] = ['agent', 'team_lead', 'admin']
  const roles: RoleInfo[] = order.map((key) => ({
    key,
    label: ROLE_LABELS[key],
    who: `Who ${key} is`,
    responsibilities: [`Responsibility of ${key}`],
    permissions: Object.keys(PERMISSION_DESCRIPTIONS).filter((code) =>
      PERMISSIONS_BY_ROLE[key].includes(code),
    ),
    user_count: counts[key] ?? 0,
  }))
  const permissions: PermissionInfo[] = Object.entries(PERMISSION_DESCRIPTIONS).map(
    ([code, description]) => ({
      code,
      description,
      allowed_roles: order.filter((key) => PERMISSIONS_BY_ROLE[key].includes(code)),
    }),
  )
  return { roles, permissions }
}

/** An empty list in the backend's paginated shape. */
export const EMPTY_PAGE: MockResult = { body: { items: [], total: 0, page: 1, page_size: 200 } }

/** The answer to GET /admin/settings before anything was saved. */
export function settingsData(overrides: Partial<SettingsData> = {}): SettingsData {
  return {
    sla: { value: 1, unit: 'business_days' },
    business_hours: { days: ['mon', 'tue', 'wed', 'thu', 'fri'], start: '09:00', end: '18:00' },
    timezone: 'America/New_York',
    holidays: ['2026-12-25', '2027-01-01'],
    is_default: true,
    updated_at: null,
    version: 'v1',
    time_zones: ['America/Chicago', 'America/New_York', 'Asia/Manila'],
    ...overrides,
  }
}

export const LEAD_FIELDS: LeadField[] = [
  { api_name: 'Street', label: 'Street', type: 'text', read_only: false, picklist: [] },
  { api_name: 'City', label: 'City', type: 'text', read_only: false, picklist: [] },
  {
    api_name: 'Lead_Status',
    label: 'Lead Status',
    type: 'picklist',
    read_only: false,
    picklist: ['Open', 'Do Not Contact'],
  },
  { api_name: 'Created_Time', label: 'Created Time', type: 'datetime', read_only: true, picklist: [] },
]

/** A published, active request type with two form fields. Pass overrides to change it. */
export function typeDetail(overrides: Partial<TypeDetail> = {}): TypeDetail {
  const definition = {
    fields: [
      {
        key: 'street',
        label: 'Street',
        input: 'text' as const,
        required: true,
        help: '',
        options: [],
        accept: [],
        max_mb: 25,
        multiple: false,
      },
      {
        key: 'proof',
        label: 'Proof',
        input: 'file' as const,
        required: false,
        help: '',
        options: [],
        accept: ['pdf'],
        max_mb: 25,
        multiple: true,
      },
    ],
    actions: [
      { kind: 'update_field' as const, from: 'street', zoho_field: 'Street' },
      { kind: 'attach_files' as const, from: 'proof' },
    ],
  }
  return {
    id: 't1',
    key: 'address_change',
    name: 'Address change',
    description: 'Customer moved',
    is_builtin: true,
    is_active: true,
    current_version: 1,
    has_draft: false,
    field_count: 2,
    actions_summary: 'Update 1 Lead field, Attach files to Lead',
    draft: null,
    current_definition: definition,
    versions: [
      {
        version: 1,
        published_at: '2026-12-01T10:00:00Z',
        published_by: null,
        field_count: 2,
        action_count: 2,
      },
    ],
    token: 'tok1',
    ...overrides,
  }
}

export function proposal(overrides: Partial<Proposal> = {}): Proposal {
  return {
    id: 'p1',
    entity_type: 'settings',
    entity_id: null,
    action: 'update',
    summary: 'Change SLA and business hours',
    status: 'pending',
    proposed_by: { id: 'me-team_lead', name: 'Kim Lo' },
    proposed_at: '2026-12-02T09:00:00Z',
    reviewed_by: null,
    reviewed_at: null,
    review_note: null,
    ...overrides,
  }
}

/** A proposal to change the SLA from 1 to 2 business days, in the detail shape. */
export function proposalDetail(overrides: Partial<ProposalDetail> = {}): ProposalDetail {
  const current = settingsData()
  return {
    ...proposal(),
    proposed: { ...current, sla: { value: 2, unit: 'business_days' } },
    current: { ...current },
    stale: false,
    ...overrides,
  }
}

/** Routes every Settings page needs: who is signed in, the roles list and the SLA settings. */
export function signedInAs(role: Role): Record<string, Route> {
  return {
    'GET /me': meFor(role),
    'GET /admin/roles': { body: rolesOverview() },
    'GET /admin/settings': { body: settingsData() },
    'GET /admin/request-types': { body: [] },
    'GET /admin/zoho/lead-fields': { body: LEAD_FIELDS },
    'GET /admin/proposals': { body: [] },
  }
}
