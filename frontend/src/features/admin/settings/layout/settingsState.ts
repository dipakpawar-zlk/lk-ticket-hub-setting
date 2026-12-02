import { createContext } from 'react'

export type RolesTab = 'roles' | 'permissions'
export type UsersTab = 'users' | 'invites'

/** The tabs chosen on the Users and Roles & permissions pages, remembered while you move between pages. */
export type SettingsState = {
  usersTab: UsersTab
  setUsersTab: (tab: UsersTab) => void
  rolesTab: RolesTab
  setRolesTab: (tab: RolesTab) => void
}

export const SettingsStateContext = createContext<SettingsState | null>(null)
