import type { Role } from '../layout/navConfig'

export type UserStatus = 'pending' | 'active' | 'disabled'

export type User = {
  email: string
  name: string
  /** "" while a new user waits for an admin to pick a role. */
  role: Role | ''
  status: UserStatus
  /** The person using the app ("Alex Tan (you)"). */
  me?: boolean
}

/**
 * The reference's sample users. All names and addresses are made up.
 * TODO(backend): GET /api/v1/admin/users will replace this list.
 */
export const INITIAL_USERS: User[] = [
  { email: 'sam.t@zlk.com', name: 'Sam Torres', role: '', status: 'pending' },
  { email: 'priya.n@zlk.com', name: 'Priya Nair', role: 'agent', status: 'active' },
  { email: 'kim.lo@zlk.com', name: 'Kim Lo', role: 'agent', status: 'active' },
  { email: 'raj.p@zlk.com', name: 'Raj Patel', role: 'admin', status: 'active' },
  { email: 'alex.t@zlk.com', name: 'Alex Tan (you)', role: 'admin', status: 'active', me: true },
  { email: 'lee.m@zlk.com', name: 'Lee Mendoza', role: 'agent', status: 'disabled' },
]

/** How many people have a role. Disabled users do not count, and neither do users waiting for a role. */
export function countByRole(users: User[], role: Role): number {
  return users.filter((user) => user.role === role && user.status !== 'disabled').length
}
