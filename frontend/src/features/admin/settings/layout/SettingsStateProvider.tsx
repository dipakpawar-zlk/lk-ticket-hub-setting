import { useMemo, useState, type ReactNode } from 'react'

import { SettingsStateContext, type RolesTab, type UsersTab } from './settingsState'

/** Remembers the chosen tabs while you move between Settings pages. Real data comes from the backend. */
export function SettingsStateProvider({ children }: { children: ReactNode }) {
  const [usersTab, setUsersTab] = useState<UsersTab>('users')
  const [rolesTab, setRolesTab] = useState<RolesTab>('roles')
  const value = useMemo(() => ({ usersTab, setUsersTab, rolesTab, setRolesTab }), [usersTab, rolesTab])
  return <SettingsStateContext.Provider value={value}>{children}</SettingsStateContext.Provider>
}
