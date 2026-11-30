import { AppShell, Group, NavLink, Text, Title } from '@mantine/core'
import { Navigate, NavLink as RouterNavLink, Route, Routes } from 'react-router'

import { SettingsLayout } from './features/admin/settings/layout/SettingsLayout'
import { RequestTypeEditPage } from './features/admin/settings/requestTypes/RequestTypeEditPage'
import { RequestTypesPage } from './features/admin/settings/requestTypes/RequestTypesPage'
import { RolesPage } from './features/admin/settings/roles/RolesPage'
import { SettingsPage } from './features/admin/settings/SettingsPage'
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

/** The current layout: header, sidebar, System status and the old Settings page. Unchanged. */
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
        <NavLink component={RouterNavLink} to="/" label="System status" />
        {/* Demo only: visible to everyone until sign-in and roles exist. Admin-only later. */}
        <NavLink component={RouterNavLink} to="/admin/settings" label="Settings" />
      </AppShell.Navbar>

      <AppShell.Main>
        <Routes>
          <Route path="/" element={<StatusPage />} />
          <Route path="/admin/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AppShell.Main>
    </AppShell>
  )
}

/**
 * Two layouts share the address bar:
 * - /admin/settings/<page> uses the Settings layout (the senior's reference design).
 * - Everything else, including / and the old /admin/settings page, uses the current layout.
 * All five Settings pages are real now.
 */
export function App() {
  return (
    <Routes>
      <Route element={<SettingsLayout />}>
        <Route path="/admin/settings/users" element={<UsersPage />} />
        <Route path="/admin/settings/roles" element={<RolesPage />} />
        <Route path="/admin/settings/request-types" element={<RequestTypesPage />} />
        <Route path="/admin/settings/request-types/edit" element={<RequestTypeEditPage />} />
        <Route path="/admin/settings/sla-hours" element={<SlaHoursPage />} />
        <Route path="/admin/settings/:section/*" element={<Navigate to="/admin/settings/users" replace />} />
      </Route>
      <Route path="*" element={<LegacyLayout />} />
    </Routes>
  )
}
