/**
 * The sidebar's groups, links and screen labels, from the senior's reference
 * (LK-Ticket-Hub-All-Screens-preview.html: GROUPS, SCREENS and navHtml).
 *
 * Who sees a link is NOT decided here. Each link names the permission it needs, and the backend
 * says which permissions the signed-in user's role has (GET /me). Hiding a link is only for
 * navigation: the server checks every call on its own.
 */

export type GroupId = 'requests' | 'review' | 'analytics' | 'settings'

export type SubLink = {
  id: string
  label: string
  /** The permission the signed-in user needs to see this link. */
  permission: string
  /** Only the Settings pages are real. The other links are placeholders and go nowhere. */
  path?: string
}

export type NavGroup = {
  id: GroupId
  label: string
  icon: string
  subs: SubLink[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'requests',
    label: 'Requests',
    icon: '✎',
    subs: [
      { id: 'new', label: 'New request', permission: 'requests.create' },
      { id: 'my', label: 'My requests', permission: 'requests.create' },
      { id: 'all', label: 'All requests', permission: 'requests.view_all' },
    ],
  },
  {
    id: 'review',
    label: 'Review',
    icon: '✓',
    subs: [
      { id: 'queue', label: 'Queue', permission: 'requests.pick_up' },
      { id: 'sync', label: 'Sync issues', permission: 'sync_issues.manage' },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: '▤',
    subs: [
      { id: 'metrics', label: 'Metrics', permission: 'metrics.view' },
      { id: 'audit', label: 'Audit log', permission: 'audit.view' },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: '⚙',
    subs: [
      { id: 'overview', label: 'Overview', permission: 'settings.propose', path: '/admin/settings' },
      { id: 'users', label: 'Users', permission: 'users.manage', path: '/admin/settings/users' },
      {
        id: 'roles',
        label: 'Roles & permissions',
        permission: 'settings.view',
        path: '/admin/settings/roles',
      },
      {
        id: 'types',
        label: 'Request types',
        permission: 'settings.view',
        path: '/admin/settings/request-types',
      },
      { id: 'sla', label: 'SLA & hours', permission: 'settings.view', path: '/admin/settings/sla-hours' },
      {
        id: 'approvals',
        label: 'Approvals',
        permission: 'settings.view',
        path: '/admin/settings/approvals',
      },
    ],
  },
]

/** A group with only the links the user's permissions allow. Groups left empty are dropped. */
export function visibleGroups(permissions: string[]): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    subs: group.subs.filter((sub) => permissions.includes(sub.permission)),
  })).filter((group) => group.subs.length > 0)
}

/**
 * The request pages are not part of this work, so these two numbers are fixed placeholders from
 * the reference (1 request that needs input, 1 overdue request).
 */
const NEEDS_INPUT_COUNT = 1
const OVERDUE_COUNT = 1

/** The coral number on a sub-link ("My requests" and "Queue"). 0 means no badge. */
export function subBadge(subId: string): number {
  if (subId === 'my') return NEEDS_INPUT_COUNT
  if (subId === 'queue') return OVERDUE_COUNT
  return 0
}

/** The coral number on a closed group: the sum of its visible links' numbers. */
export function groupBadge(group: NavGroup): number {
  return group.subs.reduce((total, sub) => total + subBadge(sub.id), 0)
}

export type SettingsScreen =
  'users' | 'roles' | 'types' | 'typeEdit' | 'sla' | 'approvals' | 'overview' | 'agentHome'

/** Each Settings screen: its name and tag in the preview strip, its URL, its link and its permission. */
export const SETTINGS_SCREENS: Record<
  SettingsScreen,
  { label: string; tag: string; path: string; activeSub: string; permission: string }
> = {
  users: {
    label: 'Users',
    tag: 'W6a · E1',
    path: '/admin/settings/users',
    activeSub: 'users',
    permission: 'users.manage',
  },
  roles: {
    label: 'Roles & permissions',
    tag: 'W6b · E1',
    path: '/admin/settings/roles',
    activeSub: 'roles',
    permission: 'settings.view',
  },
  types: {
    label: 'Request types',
    tag: 'W7 · E2, E3',
    path: '/admin/settings/request-types',
    activeSub: 'types',
    permission: 'settings.view',
  },
  typeEdit: {
    label: 'Request type',
    tag: 'W7 · E2',
    path: '/admin/settings/request-types',
    activeSub: 'types',
    permission: 'settings.view',
  },
  sla: {
    label: 'SLA & hours',
    tag: 'W8 · E4',
    path: '/admin/settings/sla-hours',
    activeSub: 'sla',
    permission: 'settings.view',
  },
  approvals: {
    label: 'Approvals',
    tag: 'E5',
    path: '/admin/settings/approvals',
    activeSub: 'approvals',
    permission: 'settings.view',
  },
  // The Team Leader's Settings home: /team_leader/settings. Only for people who may propose changes.
  overview: {
    label: 'Overview',
    tag: 'E5',
    path: '/admin/settings',
    activeSub: 'overview',
    permission: 'settings.propose',
  },
  // The Agent's home. It is not a Settings page, so no Settings link is highlighted.
  agentHome: {
    label: 'Home',
    tag: 'Agent',
    path: '/agent',
    activeSub: '',
    permission: 'requests.create',
  },
}

/** Settings URLs start with /admin/settings, or /team_leader/settings for a Team Leader. Same pages. */
export function settingsBase(role: string | null | undefined): string {
  return role === 'team_lead' ? '/team_leader/settings' : '/admin/settings'
}

/** Turns a canonical /admin/settings/... path into the one for the current role. */
export function withBase(path: string, base: string): string {
  return path.startsWith('/admin/settings') ? base + path.slice('/admin/settings'.length) : path
}

/** Where each kind of user starts. It is also where someone is sent if a page isn't theirs. */
export function homeFor(me: { status: string; permissions: string[] } | undefined): string | null {
  if (!me || me.status !== 'active') return null
  if (me.permissions.includes('users.manage')) return '/admin/settings/users'
  if (me.permissions.includes('settings.propose')) return '/team_leader/settings'
  if (me.permissions.includes('requests.create')) return '/agent'
  return null
}

/** Which Settings screen a URL belongs to. The edit page's path is the list's path plus an id. */
export function screenForPath(pathname: string): SettingsScreen | undefined {
  const trimmed = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname
  const clean = trimmed.replace(/^\/team_leader\/settings/, '/admin/settings')
  // /admin/settings/request-types/<id> is the edit page of one type.
  if (clean.startsWith(`${SETTINGS_SCREENS.types.path}/`)) return 'typeEdit'
  const found = Object.entries(SETTINGS_SCREENS).find(([, screen]) => screen.path === clean)
  return found?.[0] as SettingsScreen | undefined
}
