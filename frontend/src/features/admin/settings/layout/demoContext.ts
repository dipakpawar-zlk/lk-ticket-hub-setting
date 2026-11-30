import { createContext, type Dispatch, type SetStateAction } from 'react'

import type { Invite } from '../data/invites'
import type { User } from '../data/users'
import type { Role } from './navConfig'

export type RolesTab = 'roles' | 'permissions'
export type UsersTab = 'users' | 'invites'

/** What the Settings demo remembers while you move between its pages. Reloading the page resets it. */
export type DemoState = {
  /** The "View as" switch in the preview strip. */
  role: Role
  setRole: (role: Role) => void
  /** The sample users. The Users page changes them and the Roles & permissions page counts them per role. */
  users: User[]
  setUsers: Dispatch<SetStateAction<User[]>>
  /** The sample invites, shown on the Invites tab of the Users page. */
  invites: Invite[]
  setInvites: Dispatch<SetStateAction<Invite[]>>
  /** The tab chosen on the Users page. It is remembered while you move between pages. */
  usersTab: UsersTab
  setUsersTab: (tab: UsersTab) => void
  /** The tab chosen on Roles & permissions. It is remembered while you move between pages. */
  rolesTab: RolesTab
  setRolesTab: (tab: RolesTab) => void
}

export const DemoContext = createContext<DemoState | null>(null)
