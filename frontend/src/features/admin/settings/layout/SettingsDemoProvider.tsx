import { useMemo, useState, type ReactNode } from 'react'

import { INITIAL_INVITES, type Invite } from '../data/invites'
import { INITIAL_USERS, type User } from '../data/users'
import { DemoContext, type RolesTab, type UsersTab } from './demoContext'
import type { Role } from './navConfig'

/**
 * Holds the Settings demo's in-memory state: the "View as" role, the sample users and invites, and
 * the tabs chosen on the Users and Roles & permissions pages. Reloading the page resets all of it.
 * TODO(backend): the role will come from the signed-in user, and the users and invites from the backend.
 */
export function SettingsDemoProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>('admin')
  const [users, setUsers] = useState<User[]>(INITIAL_USERS)
  const [invites, setInvites] = useState<Invite[]>(INITIAL_INVITES)
  const [usersTab, setUsersTab] = useState<UsersTab>('users')
  const [rolesTab, setRolesTab] = useState<RolesTab>('roles')
  const value = useMemo(
    () => ({
      role,
      setRole,
      users,
      setUsers,
      invites,
      setInvites,
      usersTab,
      setUsersTab,
      rolesTab,
      setRolesTab,
    }),
    [role, users, invites, usersTab, rolesTab],
  )
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>
}
