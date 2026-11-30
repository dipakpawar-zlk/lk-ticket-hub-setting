import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router'

import { cx, ToastProvider } from '../ui'
import { SettingsDemoProvider } from './SettingsDemoProvider'
import { NAV_GROUPS, SETTINGS_SCREENS, screenForPath, type GroupId, type Role } from './navConfig'
import { PreviewStrip } from './PreviewStrip'
import theme from './referenceTheme.module.css'
import styles from './SettingsLayout.module.css'
import { SideNav } from './SideNav'
import { useDemo } from './useDemo'

/** The sidebar and the page area. It must sit inside the providers, because it uses the demo state. */
function LayoutBody() {
  const { role, setRole } = useDemo()
  const { pathname } = useLocation()
  const screen = screenForPath(pathname) ?? 'users'
  const { label, tag, activeSub } = SETTINGS_SCREENS[screen]

  // Settings is open by default. A click on a group changes that for the page and the role you
  // are on, and moving to another page or switching the "View as" role starts again with
  // Settings open.
  const [choice, setChoice] = useState<{ path: string; role: Role; group: GroupId | null } | null>(null)
  const settingsVisible = NAV_GROUPS.some((group) => group.id === 'settings' && group.roles.includes(role))
  const defaultOpen: GroupId | null = settingsVisible ? 'settings' : null
  const openGroup = choice && choice.path === pathname && choice.role === role ? choice.group : defaultOpen

  function toggleGroup(id: GroupId) {
    setChoice({ path: pathname, role, group: openGroup === id ? null : id })
  }

  // A new page starts at the top, as in the reference.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <>
      <SideNav role={role} activeSub={activeSub} openGroup={openGroup} onToggleGroup={toggleGroup} />
      <main className={styles.main}>
        <div className={styles.wrap}>
          <PreviewStrip crumb={`Settings › ${label}`} tag={tag} role={role} onRoleChange={setRole} />
          <Outlet />
        </div>
      </main>
    </>
  )
}

/**
 * The Settings area's layout. The outermost box carries the reference theme (colours, fonts and
 * base text), so everything inside it, including the toast and any modal, can use them.
 */
export function SettingsLayout() {
  return (
    <div className={cx(theme.root, styles.shell)}>
      <SettingsDemoProvider>
        <ToastProvider>
          <LayoutBody />
        </ToastProvider>
      </SettingsDemoProvider>
    </div>
  )
}
