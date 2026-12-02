import { AppShell, Group, NavLink, Text, Title } from '@mantine/core'
import { Fragment } from 'react'
import { Navigate, NavLink as RouterNavLink, Route, Routes } from 'react-router'

import { SettingsLayout } from './features/admin/settings/layout/SettingsLayout'
import { AgentHomePage } from './features/agent/AgentHomePage'
import { ApprovalsPage } from './features/admin/settings/approvals/ApprovalsPage'
import { SettingsHomePage } from './features/admin/settings/home/SettingsHomePage'
import { RequestTypeEditPage } from './features/admin/settings/requestTypes/RequestTypeEditPage'
import { RequestTypesPage } from './features/admin/settings/requestTypes/RequestTypesPage'
import { RolesPage } from './features/admin/settings/roles/RolesPage'
import { SlaHoursPage } from './features/admin/settings/sla/SlaHoursPage'
import { UsersPage } from './features/admin/settings/users/UsersPage'
import { StatusPage } from './features/system/StatusPage'

function NotFound() {
  return (
    <>
      <Title order={2}>Page not found</Title>
      <Text c="dimmed">This address doesn’t match any page. Use the menu on the left.</Text>
    </>
  )
}

/** The current layout: header, sidebar and System status. */
function LegacyLayout() {
  return (
    <AppShell header={{ height: 56 }} navbar={{ width: 220, breakpoint: 'sm' }} padding="lg">
      <AppShell.Header>
        <Group h="100%" px="lg" gap="xs">
          <Title order={1} size="h4">
            LK Ticket Hub
          </Title>
          <Text size="sm" c="dimmed">
            Service requests
          </Text>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm">
        {/* Feature pages (Requests, Queue, Admin) are added slice by slice in Stage 4. */}
        <NavLink component={RouterNavLink} to="/system-status" label="System status" />
        {/* Demo only: visible to everyone until sign-in and roles exist. Admin-only later. */}
        <NavLink component={RouterNavLink} to="/admin/settings/users" label="Settings" />
      </AppShell.Navbar>

      <AppShell.Main>
        <Routes>
          <Route path="/system-status" element={<StatusPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AppShell.Main>
    </AppShell>
  )
}

/** Settings has the same pages under two starts: Main Admins use /admin/settings, Team Leaders /team_leader/settings. */
const SETTINGS_BASES = ['/admin/settings', '/team_leader/settings']

/**
 * Two layouts share the address bar:
 * - Settings, the Agent home and "/" use the Settings layout (the senior's reference design).
 *   Each person only sees the pages their permissions allow (the server checks every call too). A page
 *   that is not theirs sends them to their own home: Main Admin -> /admin/settings/users,
 *   Team Leader -> /team_leader/settings, Agent -> /agent.
 * - /system-status and every other address use the current layout (System status, "Page not found").
 */
export function App() {
  return (
    <Routes>
      <Route element={<SettingsLayout />}>
        {SETTINGS_BASES.map((base) => (
          <Fragment key={base}>
            <Route path={`${base}/users`} element={<UsersPage />} />
            <Route path={`${base}/roles`} element={<RolesPage />} />
            <Route path={`${base}/request-types`} element={<RequestTypesPage />} />
            <Route path={`${base}/request-types/:typeId`} element={<RequestTypeEditPage />} />
            <Route path={`${base}/sla-hours`} element={<SlaHoursPage />} />
            <Route path={`${base}/approvals`} element={<ApprovalsPage />} />
          </Fragment>
        ))}
        <Route path="/team_leader/settings" element={<SettingsHomePage />} />
        <Route path="/agent" element={<AgentHomePage />} />
        {/* Only a Main Admin gets here: everyone else is sent to their own home by the layout. */}
        <Route path="/" element={<Navigate to="/admin/settings/users" replace />} />
        <Route path="/admin/settings" element={<Navigate to="/admin/settings/users" replace />} />
        {SETTINGS_BASES.map((base) => (
          <Route key={base} path={`${base}/:section/*`} element={<Navigate to="/" replace />} />
        ))}
      </Route>
      <Route path="*" element={<LegacyLayout />} />
    </Routes>
  )
}
