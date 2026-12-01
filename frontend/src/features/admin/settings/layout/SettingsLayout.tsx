import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'

import { ApiError } from '../../../../api/client'
import { errorMessage, useMe } from '../api'
import { Button, Callout, cx, ToastProvider } from '../ui'
import {
  visibleGroups,
  homeFor,
  settingsBase,
  SETTINGS_SCREENS,
  screenForPath,
  type GroupId,
} from './navConfig'
import { PreviewStrip } from './PreviewStrip'
import theme from './referenceTheme.module.css'
import { SettingsStateProvider } from './SettingsStateProvider'
import styles from './SettingsLayout.module.css'
import { SideNav } from './SideNav'

/** What the page area shows when the signed-in user can't be loaded, or may not see this page. */
function Notice({ title, children, retry }: { title: string; children: string; retry?: () => void }) {
  return (
    <>
      <Callout tone="warn" icon="!" title={title}>
        <div>{children}</div>
      </Callout>
      {retry && (
        <div>
          <Button onClick={retry}>Try again</Button>
        </div>
      )}
    </>
  )
}

/**
 * The sidebar and the page area. It asks the backend who is signed in (GET /me) and shows only what
 * that user's permissions allow. This is for navigation only: every API call is checked again by the
 * server, so a user whose role changed is refused there even with an old page or URL still open.
 */
function LayoutBody() {
  const me = useMe()
  const { pathname } = useLocation()
  const screen = screenForPath(pathname) ?? 'users'
  const { label, tag, activeSub, permission } = SETTINGS_SCREENS[screen]

  const permissions = me.data?.status === 'active' ? me.data.permissions : []
  const profile = me.data?.role_label ? { name: me.data.name, label: me.data.role_label } : undefined

  // Settings is open by default (when this user may see it). A click on a group changes that for the
  // page you are on, and moving to another page starts again with Settings open.
  const [choice, setChoice] = useState<{ path: string; group: GroupId | null } | null>(null)
  const settingsVisible = visibleGroups(permissions).some((group) => group.id === 'settings')
  const defaultOpen: GroupId | null = settingsVisible ? 'settings' : null
  const openGroup = choice && choice.path === pathname ? choice.group : defaultOpen

  function toggleGroup(id: GroupId) {
    setChoice({ path: pathname, group: openGroup === id ? null : id })
  }

  // A new page starts at the top, as in the reference.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  let content
  if (me.isPending) {
    content = <p role="status">Loading…</p>
  } else if (me.isError) {
    const signedOut = me.error instanceof ApiError && me.error.status === 401
    content = signedOut ? (
      <Notice title="Sign-in is required">
        Settings needs a signed-in user. Sign-in isn’t available yet, so this page can’t be used for now.
      </Notice>
    ) : (
      <Notice title="Can’t load your account" retry={() => void me.refetch()}>
        {errorMessage(me.error)}
      </Notice>
    )
  } else if (!permissions.includes(permission)) {
    // Not this person's page (an old tab, a typed address, or a role that just changed): send them
    // to their own home, so nothing from the previous role stays on screen.
    const home = homeFor(me.data)
    if (home && home !== pathname.replace(/\/$/, '')) return <Navigate to={home} replace />
    content = (
      <Notice title="You don’t have access to this page">
        Your role doesn’t include it. Ask a Main Admin if you need it.
      </Notice>
    )
  } else {
    content = <Outlet />
  }

  return (
    <>
      <SideNav
        permissions={permissions}
        profile={profile}
        base={settingsBase(me.data?.role)}
        activeSub={activeSub}
        openGroup={openGroup}
        onToggleGroup={toggleGroup}
      />
      <main className={styles.main}>
        <div className={styles.wrap}>
          <PreviewStrip crumb={`${screen === 'agentHome' ? 'Agent' : 'Settings'} › ${label}`} tag={tag} />
          {content}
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
      <SettingsStateProvider>
        <ToastProvider>
          <LayoutBody />
        </ToastProvider>
      </SettingsStateProvider>
    </div>
  )
}
