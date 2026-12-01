import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import { mockApi, signedInAs } from '../../../../test/mockApi'
import { renderWithProviders } from '../../../../test/render'

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

describe('the Team Leader Settings home', () => {
  it('lists only the Settings pages a Team Leader may use, with /team_leader/settings links', async () => {
    mockApi(signedInAs('team_lead'))
    renderWithProviders(<App />, { route: '/team_leader/settings/' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument()
    const main = within(screen.getByRole('main'))
    const hrefs = main.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/team_leader/settings/roles',
        '/team_leader/settings/request-types',
        '/team_leader/settings/sla-hours',
        '/team_leader/settings/approvals',
      ]),
    )
    expect(main.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
    expect(main.getByText(/A Main Admin approves your changes/)).toBeInTheDocument()
  })

  it('opens the Team Leader pages under /team_leader/settings and keeps the address', async () => {
    mockApi(signedInAs('team_lead'))
    renderWithProviders(<App />, { route: '/team_leader/settings/sla-hours' })

    expect(await screen.findByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
    expect(await screen.findByText('Changes need approval')).toBeInTheDocument()
  })
})

describe('the Agent home', () => {
  it('shows the Agent home and no Settings anywhere in the menu', async () => {
    mockApi(signedInAs('agent'))
    renderWithProviders(<App />, { route: '/agent' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Agent home' })).toBeInTheDocument()
    const nav = within(screen.getByRole('navigation', { name: 'Main' }))
    expect(nav.queryByText(/Settings/)).not.toBeInTheDocument()
    expect(screen.getByText(/Settings is not available to Agents/)).toBeInTheDocument()
  })

  it('sends everyone to their own home from the root address', async () => {
    for (const [role, heading] of [
      ['admin', 'Users'],
      ['team_lead', 'Overview'],
      ['agent', 'Agent home'],
    ] as const) {
      mockApi({
        ...signedInAs(role),
        'GET /admin/users': { body: { items: [], total: 0, page: 1, page_size: 200 } },
        'GET /admin/invites': { body: { items: [], total: 0, page: 1, page_size: 200 } },
      })
      const view = renderWithProviders(<App />, { route: '/' })

      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
      view.unmount()
    }
  })

  it('does not let an Agent open Settings by typing the address', async () => {
    const api = mockApi(signedInAs('agent'))
    renderWithProviders(<App />, { route: '/admin/settings/users' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Agent home' })).toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/users')).toHaveLength(0)
  })
})
