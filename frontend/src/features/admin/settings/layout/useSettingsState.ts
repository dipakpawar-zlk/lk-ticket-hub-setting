import { useContext } from 'react'

import { SettingsStateContext, type SettingsState } from './settingsState'

export function useSettingsState(): SettingsState {
  const state = useContext(SettingsStateContext)
  if (!state) throw new Error('useSettingsState must be used inside <SettingsStateProvider>.')
  return state
}
