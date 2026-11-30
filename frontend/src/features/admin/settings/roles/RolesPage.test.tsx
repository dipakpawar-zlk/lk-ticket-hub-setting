import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import { renderWithProviders } from '../../../../test/render'
import { countByRole, type User } from '../data/users'
import { SettingsDemoProvider } from '../layout/SettingsDemoProvider'
import { RolesPage } from './RolesPage'

beforeEach(() => {
  // The Settings layout scrolls to the top on a page change, and jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

function renderPage() {
  return render(
    <SettingsDemoProvider>
      <RolesPage />
    </SettingsDemoProvider>,
  )
}

const cellTexts = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent)

describe('RolesPage', () => {
  it('shows the crumb, the title, the description and the two tabs', () => {
    renderPage()

    expect(screen.getByText('Settings')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Roles & permissions' })).toBeInTheDocument()
    expect(
      screen.getByText('The two roles and what each can do. Fixed in Phase 1 (read-only).'),
    ).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Roles (2)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Permissions (11)' })).toHaveAttribute('aria-selected', 'false')
  })

  it('lists the Agent and Admin roles with their live user counts', () => {
    renderPage()

    const [header, agentRow, adminRow] = screen.getAllByRole('row')
    expect(
      within(header)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Role', 'Who', 'Can', 'Users'])
    // Priya and Kim are the active agents. Lee is disabled and Sam is waiting for a role.
    expect(cellTexts(agentRow)).toEqual([
      'Agentagent',
      'Team members',
      'Raise a request · See all requests and their details · Reply to a request that needs more info, add comments',
      '2',
    ])
    // Raj and Alex are the active admins.
    expect(cellTexts(adminRow)).toEqual([
      'Adminadmin',
      'Team leads',
      'Everything an agent can do · Pick up · Apply & Complete in Zoho · Metrics · Request types · SLA & hours · Sync issues · Audit log · Settings',
      '2',
    ])
  })

  it('lists the eleven permissions on the Permissions tab', async () => {
    const user = userEvent.setup()
    const { container } = renderPage()

    await user.click(screen.getByRole('tab', { name: 'Permissions (11)' }))

    expect(screen.getByRole('tab', { name: 'Permissions (11)' })).toHaveAttribute('aria-selected', 'true')
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(12)
    expect(
      within(rows[0])
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Permission', 'What it allows', 'Agent', 'Admin'])
    expect(rows.slice(1).map(cellTexts)).toEqual([
      ['requests.create', 'Raise a request', '✓', '✓'],
      ['requests.view_all', 'See all requests and their details', '✓', '✓'],
      ['requests.reply', 'Reply to a request that needs more info, add comments', '✓', '✓'],
      ['requests.pick_up', 'Pick up or assign a request', '—', '✓'],
      ['requests.resolve', 'Ask for info, Apply & Complete in Zoho, reject', '—', '✓'],
      ['metrics.view', 'See the Metrics screen', '—', '✓'],
      ['request_types.manage', 'Create, edit, publish and turn off request types', '—', '✓'],
      ['sla.manage', 'SLA, business hours, time zone, holidays', '—', '✓'],
      ['sync_issues.manage', 'See and retry Zoho sync issues', '—', '✓'],
      ['audit.view', 'Search the audit log', '—', '✓'],
      ['users.manage', 'Settings: users, invites, roles and permissions', '—', '✓'],
    ])
    expect(container.querySelectorAll('code')).toHaveLength(11)
  })

  it('remembers the chosen tab while you move to another page and back', async () => {
    const user = userEvent.setup()
    function Harness() {
      const [show, setShow] = useState(true)
      return (
        <SettingsDemoProvider>
          <button type="button" onClick={() => setShow(!show)}>
            toggle
          </button>
          {show && <RolesPage />}
        </SettingsDemoProvider>
      )
    }
    render(<Harness />)

    await user.click(screen.getByRole('tab', { name: 'Permissions (11)' }))
    await user.click(screen.getByRole('button', { name: 'toggle' }))
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'toggle' }))
    expect(screen.getByRole('tab', { name: 'Permissions (11)' })).toHaveAttribute('aria-selected', 'true')
  })

  it('is read-only: the tables have no buttons or fields', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(within(screen.getByRole('table')).queryAllByRole('button')).toHaveLength(0)
    expect(within(screen.getByRole('table')).queryAllByRole('textbox')).toHaveLength(0)

    await user.click(screen.getByRole('tab', { name: 'Permissions (11)' }))
    expect(within(screen.getByRole('table')).queryAllByRole('button')).toHaveLength(0)
    expect(within(screen.getByRole('table')).queryAllByRole('textbox')).toHaveLength(0)
  })

  it('looks the same in the Agent and Admin views; only the sidebar changes', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/admin/settings/roles' })
    const tableBefore = screen.getByRole('table').innerHTML
    const nav = () => screen.getByRole('navigation', { name: 'Main' })

    await user.click(screen.getByRole('button', { name: 'Agent' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Roles & permissions' })).toBeInTheDocument()
    expect(screen.getByRole('table').innerHTML).toBe(tableBefore)
    expect(within(nav()).queryByRole('button', { name: /^Settings/ })).not.toBeInTheDocument()
    expect(within(nav()).getByRole('button', { name: /^Requests/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Admin' }))

    expect(screen.getByRole('table').innerHTML).toBe(tableBefore)
    const subs = within(screen.getByTestId('nav-subs'))
    expect(subs.getByRole('link', { name: 'Roles & permissions' })).toHaveAttribute('aria-current', 'page')
  })
})

describe('countByRole', () => {
  it('counts a role, leaving out disabled users and users still waiting for a role', () => {
    const users: User[] = [
      { email: 'a@x.com', name: 'A', role: 'agent', status: 'active' },
      { email: 'b@x.com', name: 'B', role: 'agent', status: 'disabled' },
      { email: 'c@x.com', name: 'C', role: '', status: 'pending' },
      { email: 'd@x.com', name: 'D', role: 'admin', status: 'active' },
      { email: 'e@x.com', name: 'E', role: 'agent', status: 'active' },
    ]

    expect(countByRole(users, 'agent')).toBe(2)
    expect(countByRole(users, 'admin')).toBe(1)
  })
})
