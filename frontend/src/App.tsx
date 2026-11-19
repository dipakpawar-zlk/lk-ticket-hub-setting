import { AppShell, Group, NavLink, Text, Title } from '@mantine/core'
import { NavLink as RouterNavLink, Route, Routes } from 'react-router'

import { StatusPage } from './features/system/StatusPage'

function NotFound() {
  return (
    <>
      <Title order={2}>Page not found</Title>
      <Text c="dimmed">This address doesn’t match any page. Use the menu on the left.</Text>
    </>
  )
}

export function App() {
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
      </AppShell.Navbar>

      <AppShell.Main>
        <Routes>
          <Route path="/" element={<StatusPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AppShell.Main>
    </AppShell>
  )
}
