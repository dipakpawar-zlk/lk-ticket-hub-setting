export type Permission = {
  /** The permission's code name. */
  code: string
  /** What it allows, in plain words. */
  description: string
  /** True when the Agent role has it. The Admin role has every permission. */
  agent: boolean
}

/**
 * The reference's permission catalog (it says: "Same catalog as backend/app/security/permissions.py").
 * TODO(backend): the real catalog will come from the backend.
 */
export const PERMISSIONS: Permission[] = [
  { code: 'requests.create', description: 'Raise a request', agent: true },
  { code: 'requests.view_all', description: 'See all requests and their details', agent: true },
  {
    code: 'requests.reply',
    description: 'Reply to a request that needs more info, add comments',
    agent: true,
  },
  { code: 'requests.pick_up', description: 'Pick up or assign a request', agent: false },
  {
    code: 'requests.resolve',
    description: 'Ask for info, Apply & Complete in Zoho, reject',
    agent: false,
  },
  { code: 'metrics.view', description: 'See the Metrics screen', agent: false },
  {
    code: 'request_types.manage',
    description: 'Create, edit, publish and turn off request types',
    agent: false,
  },
  { code: 'sla.manage', description: 'SLA, business hours, time zone, holidays', agent: false },
  { code: 'sync_issues.manage', description: 'See and retry Zoho sync issues', agent: false },
  { code: 'audit.view', description: 'Search the audit log', agent: false },
  {
    code: 'users.manage',
    description: 'Settings: users, invites, roles and permissions',
    agent: false,
  },
]
