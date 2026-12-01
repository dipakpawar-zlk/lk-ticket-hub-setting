import { useMe } from '../api'
import { settingsBase, withBase } from './navConfig'

/** Gives a canonical /admin/settings/... path the right start for the signed-in role. */
export function useSettingsPath(): (path: string) => string {
  const me = useMe()
  const base = settingsBase(me.data?.role)
  return (path) => withBase(path, base)
}
