/**
 * The sidebar's groups, links, counts and screen labels, copied from the senior's reference
 * (LK-Ticket-Hub-All-Screens-preview.html: GROUPS, SCREENS and navHtml).
 */

export type Role = 'agent' | 'admin'
export type GroupId = 'requests' | 'review' | 'analytics' | 'settings'

export type SubLink = {
  id: string
  label: string
  /** Who sees this link in the sidebar. */
  roles: Role[]
  /** Only the Settings pages are real. The other links are placeholders and go nowhere. */
  path?: string
}

export type NavGroup = {
  id: GroupId
  label: string
  icon: string
  roles: Role[]
  subs: SubLink[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'requests',
    label: 'Requests',
    icon: '✎',
    roles: ['agent', 'admin'],
    subs: [
      { id: 'new', label: 'New request', roles: ['agent', 'admin'] },
      { id: 'my', label: 'My requests', roles: ['agent'] },
      { id: 'all', label: 'All requests', roles: ['agent', 'admin'] },
    ],
  },
  {
    id: 'review',
    label: 'Review',
    icon: '✓',
    roles: ['admin'],
    subs: [
      { id: 'queue', label: 'Queue', roles: ['admin'] },
      { id: 'sync', label: 'Sync issues', roles: ['admin'] },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: '▤',
    roles: ['admin'],
    subs: [
      { id: 'metrics', label: 'Metrics', roles: ['admin'] },
      { id: 'audit', label: 'Audit log', roles: ['admin'] },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: '⚙',
    roles: ['admin'],
    subs: [
      { id: 'users', label: 'Users', roles: ['admin'], path: '/admin/settings/users' },
      { id: 'roles', label: 'Roles & permissions', roles: ['admin'], path: '/admin/settings/roles' },
      { id: 'types', label: 'Request types', roles: ['admin'], path: '/admin/settings/request-types' },
      { id: 'sla', label: 'SLA & hours', roles: ['admin'], path: '/admin/settings/sla-hours' },
    ],
  },
]

/**
 * The reference's sample requests give 1 request that needs Priya's input and 1 overdue request.
 * These are fixed numbers here, because the request pages are not part of this work.
 */
const NEEDS_INPUT_COUNT = 1
const OVERDUE_COUNT = 1

/** The coral number on a sub-link ("My requests" and "Queue"). 0 means no badge. */
export function subBadge(subId: string): number {
  if (subId === 'my') return NEEDS_INPUT_COUNT
  if (subId === 'queue') return OVERDUE_COUNT
  return 0
}

/** The coral number on a closed group. 0 means no badge. */
export function groupBadge(groupId: GroupId, role: Role): number {
  if (groupId === 'requests' && role === 'agent') return NEEDS_INPUT_COUNT
  if (groupId === 'review') return OVERDUE_COUNT
  return 0
}

/** The person shown at the bottom of the sidebar. */
export const PROFILES: Record<Role, { name: string; label: string }> = {
  agent: { name: 'Priya Nair', label: 'Agent' },
  admin: { name: 'Alex Tan', label: 'Admin' },
}

export type SettingsScreen = 'users' | 'roles' | 'types' | 'typeEdit' | 'sla'

/** Each Settings screen: its name and tag in the preview strip, its URL, and its sidebar link. */
export const SETTINGS_SCREENS: Record<
  SettingsScreen,
  { label: string; tag: string; path: string; activeSub: string }
> = {
  users: { label: 'Users', tag: 'W6a · E1', path: '/admin/settings/users', activeSub: 'users' },
  roles: { label: 'Roles & permissions', tag: 'W6b · E1', path: '/admin/settings/roles', activeSub: 'roles' },
  types: {
    label: 'Request types',
    tag: 'W7 · E2, E3',
    path: '/admin/settings/request-types',
    activeSub: 'types',
  },
  typeEdit: {
    label: 'Request type',
    tag: 'W7 · E2',
    path: '/admin/settings/request-types/edit',
    activeSub: 'types',
  },
  sla: { label: 'SLA & hours', tag: 'W8 · E4', path: '/admin/settings/sla-hours', activeSub: 'sla' },
}

/** Which Settings screen a URL belongs to. */
export function screenForPath(pathname: string): SettingsScreen | undefined {
  const clean = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname
  const found = Object.entries(SETTINGS_SCREENS).find(([, screen]) => screen.path === clean)
  return found?.[0] as SettingsScreen | undefined
}
