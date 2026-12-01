import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { apiError, mockApi, rolesOverview } from '../../../../test/mockApi'
import { renderWithProviders } from '../../../../test/render'
import { SettingsStateProvider } from '../layout/SettingsStateProvider'
import { ToastProvider } from '../ui'
import { RolesPage } from './RolesPage'

function renderPage() {
  return renderWithProviders(
    <SettingsStateProvider>
      <ToastProvider>
        <RolesPage />
      </ToastProvider>
    </SettingsStateProvider>,
  )
}

const rowOf = (text: string) => screen.getByText(text).closest('tr') as HTMLElement

describe('RolesPage: the Roles tab', () => {
  it('shows the three roles with their description, responsibilities and live user counts', async () => {
    mockApi({ 'GET /admin/roles': { body: rolesOverview({ agent: 5, team_lead: 2, admin: 1 }) } })
    renderPage()

    expect(await screen.findByRole('tab', { name: 'Roles (3)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Roles & permissions' })).toBeInTheDocument()
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual([
      'Agentagent',
      'Team Leaderteam_lead',
      'Main Adminadmin',
    ])
    expect(within(rows[0]).getAllByRole('cell')[4]).toHaveTextContent('5')
    expect(within(rows[1]).getAllByRole('cell')[4]).toHaveTextContent('2')
    expect(within(rows[2]).getAllByRole('cell')[4]).toHaveTextContent('1')
    expect(screen.getByText('Who team_lead is')).toBeInTheDocument()
    expect(screen.getByText('Responsibility of admin')).toBeInTheDocument()
  })

  it('lists what each role is allowed and restricted, from the backend’s catalog', async () => {
    mockApi({ 'GET /admin/roles': { body: rolesOverview() } })
    renderPage()
    await screen.findByRole('tab', { name: 'Roles (3)' })

    const [agent, , admin] = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    const [, , agentAllowed, agentRestricted] = within(agent).getAllByRole('cell')
    expect(agentAllowed).toHaveTextContent('Raise a request')
    expect(agentAllowed).not.toHaveTextContent('Settings: users, invites, roles and permissions')
    expect(agentRestricted).toHaveTextContent('Settings: users, invites, roles and permissions')
    const [, , adminAllowed, adminRestricted] = within(admin).getAllByRole('cell')
    expect(adminAllowed).toHaveTextContent('Settings: users, invites, roles and permissions')
    expect(adminRestricted).toHaveTextContent('Raise a request') // Main Admin doesn't raise requests (PRD)
  })
})

describe('RolesPage: the Permissions tab', () => {
  async function openPermissions() {
    const user = userEvent.setup()
    await screen.findByRole('tab', { name: /^Permissions/ })
    await user.click(screen.getByRole('tab', { name: /^Permissions/ }))
  }

  it('shows the full matrix with Allowed and Restricted for each of the three roles', async () => {
    mockApi({ 'GET /admin/roles': { body: rolesOverview() } })
    renderPage()
    await openPermissions()

    const headers = within(screen.getByRole('table'))
      .getAllByRole('columnheader')
      .map((h) => h.textContent)
    expect(headers).toEqual(['Permission', 'What it allows', 'Agent', 'Team Leader', 'Main Admin', 'Scope'])
    expect(screen.getByRole('tab', { name: 'Permissions (14)' })).toBeInTheDocument()

    const create = within(rowOf('requests.create')).getAllByRole('cell')
    expect([create[2], create[3], create[4]].map((c) => c.textContent)).toEqual([
      '✓ Allowed',
      '✓ Allowed',
      '— Restricted',
    ])
    const users = within(rowOf('users.manage')).getAllByRole('cell')
    expect([users[2], users[3], users[4]].map((c) => c.textContent)).toEqual([
      '— Restricted',
      '— Restricted',
      '✓ Allowed',
    ])
  })

  it('marks Main Admin-only and Team Leader-only permissions', async () => {
    mockApi({ 'GET /admin/roles': { body: rolesOverview() } })
    renderPage()
    await openPermissions()

    expect(within(rowOf('users.manage')).getByText('Main Admin only')).toBeInTheDocument()
    expect(within(rowOf('settings.approve')).getByText('Main Admin only')).toBeInTheDocument()
    expect(within(rowOf('settings.propose')).getByText('Team Leader only')).toBeInTheDocument()
    expect(within(rowOf('requests.create')).queryByText(/only$/)).not.toBeInTheDocument()
  })

  it('uses whatever the backend says, with no matrix of its own in the page', async () => {
    const overview = rolesOverview()
    overview.permissions = overview.permissions.map((p) =>
      p.code === 'audit.view' ? { ...p, allowed_roles: ['agent', 'admin'] } : p,
    )
    mockApi({ 'GET /admin/roles': { body: overview } })
    renderPage()
    await openPermissions()

    const cells = within(rowOf('audit.view')).getAllByRole('cell')
    expect([cells[2], cells[3], cells[4]].map((c) => c.textContent)).toEqual([
      '✓ Allowed',
      '— Restricted',
      '✓ Allowed',
    ])
  })

  it('remembers the chosen tab', async () => {
    mockApi({ 'GET /admin/roles': { body: rolesOverview() } })
    renderPage()
    await openPermissions()

    expect(screen.getByRole('tab', { name: /^Permissions/ })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('RolesPage: loading and errors', () => {
  it('shows a loading message first', () => {
    mockApi({ 'GET /admin/roles': { body: rolesOverview() } })
    renderPage()

    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it('shows the backend’s message on an error, and "Try again" loads it again', async () => {
    const user = userEvent.setup()
    const routes = {
      'GET /admin/roles': apiError(403, 'permission_denied', 'Your role doesn’t allow this action.'),
    }
    const api = mockApi(routes)
    renderPage()
    expect(await screen.findByText('Your role doesn’t allow this action.')).toBeInTheDocument()

    Object.assign(routes, { 'GET /admin/roles': { body: rolesOverview() } })
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('tab', { name: 'Roles (3)' })).toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/roles')).toHaveLength(2)
  })
})
