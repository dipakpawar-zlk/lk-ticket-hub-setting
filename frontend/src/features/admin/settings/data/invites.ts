import type { Role } from '../layout/navConfig'

export type InviteStatus = 'pending' | 'used' | 'expired' | 'revoked'

export type Invite = {
  email: string
  role: Role
  status: InviteStatus
  /** Shown as text, for example "03 Dec 2026 10:29". "—" when the invite can no longer be used. */
  expires: string
}

/**
 * The reference's sample invites. All names and addresses are made up.
 * TODO(backend): GET /api/v1/admin/invites will replace this list.
 */
export const INITIAL_INVITES: Invite[] = [
  { email: 'ana.r@zlk.com', role: 'agent', status: 'pending', expires: '03 Dec 2026 10:29' },
  { email: 'jo.b@zlk.com', role: 'admin', status: 'pending', expires: '02 Dec 2026 16:05' },
  { email: 'raj.p@zlk.com', role: 'admin', status: 'used', expires: '—' },
  { email: 'old.user@zlk.com', role: 'agent', status: 'expired', expires: '20 Nov 2026 08:10' },
]
