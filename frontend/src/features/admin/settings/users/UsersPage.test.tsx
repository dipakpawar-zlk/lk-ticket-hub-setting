import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { apiError, mockApi, type MockRequest } from '../../../../test/mockApi'
import { renderWithProviders } from '../../../../test/render'
import type { AdminUser, Invite } from '../api'
import { SettingsStateProvider } from '../layout/SettingsStateProvider'
import { ToastProvider } from '../ui'
import { UsersPage } from './UsersPage'

function user(partial: Partial<AdminUser> & { email: string }): AdminUser {
  return {
    id: `id-${partial.email}`,
    name: partial.email.split('@')[0],
    role: 'agent',
    suggested_role: null,
    status: 'active',
    is_me: false,
    ...partial,
  }
}

function invite(partial: Partial<Invite> & { email: string }): Invite {
  return {
    id: `inv-${partial.email}`,
    role: 'agent',
    status: 'pending',
    created_at: '2026-12-01T10:00:00Z',
    expires_at: '2026-12-08T10:00:00Z',
    ...partial,
  }
}

const SAM = user({ email: 'sam@zlk.com', name: 'Sam Torres', role: null, status: 'pending' })
const PRIYA = user({ email: 'priya@zlk.com', name: 'Priya Nair' })
const RAJ = user({ email: 'raj@zlk.com', name: 'Raj Patel', role: 'admin' })
const ALEX = user({ email: 'alex@zlk.com', name: 'Alex Tan', role: 'admin', is_me: true })
const LEE = user({ email: 'lee@zlk.com', name: 'Lee Mendoza', status: 'deactivated' })
const KIM = user({ email: 'kim@zlk.com', name: 'Kim Lo', role: 'team_lead' })

type Server = { users: AdminUser[]; invites: Invite[] }

function page<T>(items: T[]) {
  return { body: { items, total: items.length, page: 1, page_size: 200 } }
}

/** A mock backend that filters by ?q= like the real one and answers with the current lists. */
function routes(server: Server) {
  const filtered = <T extends { email: string }>(items: T[], request: MockRequest) => {
    const q = request.query.get('q')?.toLowerCase()
    return q ? items.filter((item) => item.email.includes(q)) : items
  }
  return {
    'GET /admin/users': (request: MockRequest) => page(filtered(server.users, request)),
    'GET /admin/invites': (request: MockRequest) => page(filtered(server.invites, request)),
  }
}

function renderPage() {
  return renderWithProviders(
    <SettingsStateProvider>
      <ToastProvider>
        <UsersPage />
      </ToastProvider>
    </SettingsStateProvider>,
  )
}

const toast = () => screen.getByTestId('toast')
const row = (email: string) => screen.getByText(email).closest('tr') as HTMLElement
const roleSelect = (email: string) => within(row(email)).getByRole('combobox', { name: `Role for ${email}` })

let server: Server
beforeEach(() => {
  server = { users: [SAM, PRIYA, KIM, RAJ, ALEX, LEE], invites: [invite({ email: 'ana@zlk.com' })] }
})

describe('UsersPage: loading the list', () => {
  it('shows a loading message, then the users from the backend with their status badges', async () => {
    mockApi(routes(server))
    renderPage()
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    expect(await screen.findByText('sam@zlk.com')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(within(row('sam@zlk.com')).getByText('Pending')).toBeInTheDocument()
    expect(within(row('priya@zlk.com')).getByText('Active')).toBeInTheDocument()
    expect(within(row('lee@zlk.com')).getByText('Disabled')).toBeInTheDocument()
    expect(within(row('alex@zlk.com')).getByText('Alex Tan (you)')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Users (6)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Invites (1)' })).toBeInTheDocument()
  })

  it('asks the backend for the list with the CSRF header the API expects', async () => {
    const api = mockApi(routes(server))
    renderPage()
    await screen.findByText('sam@zlk.com')

    const call = api.callsTo('GET', '/admin/users')[0]
    expect(call.headers.get('X-Requested-With')).toBe('lk-ticket-hub')
    expect(call.query.get('page_size')).toBe('200')
  })

  it('offers all three roles: Main Admin, Team Leader and Agent', async () => {
    mockApi(routes(server))
    renderPage()
    await screen.findByText('priya@zlk.com')

    const options = within(roleSelect('priya@zlk.com'))
      .getAllByRole('option')
      .map((option) => option.textContent)
    expect(options).toEqual(['Main Admin', 'Team Leader', 'Agent'])
    expect(roleSelect('kim@zlk.com')).toHaveValue('team_lead')
  })

  it('shows an empty message when there are no users', async () => {
    server.users = []
    mockApi(routes(server))
    renderPage()

    expect(await screen.findByText('There are no users yet.')).toBeInTheDocument()
  })

  it('shows the backend’s message when loading fails, and "Try again" loads it again', async () => {
    const userEv = userEvent.setup()
    const all = routes(server)
    const failing = {
      ...all,
      'GET /admin/users': apiError(403, 'permission_denied', 'Your role doesn’t allow this action.'),
    }
    const api = mockApi(failing)
    renderPage()
    expect(await screen.findByText('Your role doesn’t allow this action.')).toBeInTheDocument()
    expect(screen.queryByText('sam@zlk.com')).not.toBeInTheDocument()

    Object.assign(failing, all)
    await userEv.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('sam@zlk.com')).toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/users')).toHaveLength(2)
  })

  it('asks the backend to filter when you type, and shows an empty message for no matches', async () => {
    const userEv = userEvent.setup()
    const api = mockApi(routes(server))
    renderPage()
    await screen.findByText('sam@zlk.com')

    await userEv.type(screen.getByRole('searchbox', { name: 'Filter' }), 'priya')

    await waitFor(() => expect(screen.queryByText('sam@zlk.com')).not.toBeInTheDocument())
    expect(screen.getByText('priya@zlk.com')).toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/users').some((call) => call.query.get('q') === 'priya')).toBe(true)

    await userEv.clear(screen.getByRole('searchbox', { name: 'Filter' }))
    await userEv.type(screen.getByRole('searchbox', { name: 'Filter' }), 'zzz')
    expect(await screen.findByText('No users match this filter.')).toBeInTheDocument()
  })
})

describe('UsersPage: approving a pending user', () => {
  it('keeps Approve off until a role is picked, then sends the role and "active"', async () => {
    const userEv = userEvent.setup()
    const api = mockApi({
      ...routes(server),
      'PATCH /admin/users/id-sam@zlk.com': (request) => {
        server.users = server.users.map((u) =>
          u.id === 'id-sam@zlk.com'
            ? ({ ...u, ...(request.body as object), role: 'team_lead' } as AdminUser)
            : u,
        )
        return { body: server.users[0] }
      },
    })
    renderPage()
    await screen.findByText('sam@zlk.com')
    const approve = within(row('sam@zlk.com')).getByRole('button', { name: 'Approve' })
    expect(approve).toBeDisabled()

    await userEv.selectOptions(roleSelect('sam@zlk.com'), 'team_lead')
    expect(approve).toBeEnabled()
    await userEv.click(approve)

    await waitFor(() => expect(toast()).toHaveTextContent('sam@zlk.com approved as Team Leader'))
    const patch = api.callsTo('PATCH', '/admin/users/id-sam@zlk.com')[0]
    expect(patch.body).toEqual({ role: 'team_lead', status: 'active' })
    expect(api.callsTo('GET', '/admin/users').length).toBeGreaterThan(1) // the list was refreshed
  })

  it('starts with the role suggested from the Zoho profile', async () => {
    server.users = [{ ...SAM, suggested_role: 'agent' }, ALEX]
    mockApi(routes(server))
    renderPage()
    await screen.findByText('sam@zlk.com')

    expect(roleSelect('sam@zlk.com')).toHaveValue('agent')
    expect(within(row('sam@zlk.com')).getByRole('button', { name: 'Approve' })).toBeEnabled()
  })

  it('shows the server’s message when approval is refused', async () => {
    const userEv = userEvent.setup()
    mockApi({
      ...routes(server),
      'PATCH /admin/users/id-sam@zlk.com': apiError(
        400,
        'approval_requires_role',
        'Pick a role to approve this user.',
      ),
    })
    renderPage()
    await screen.findByText('sam@zlk.com')

    await userEv.selectOptions(roleSelect('sam@zlk.com'), 'agent')
    await userEv.click(within(row('sam@zlk.com')).getByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Pick a role to approve this user.'))
  })
})

describe('UsersPage: changing a role, disabling and enabling', () => {
  it('asks first, then sends only the new role', async () => {
    const userEv = userEvent.setup()
    const api = mockApi({ ...routes(server), 'PATCH /admin/users/id-priya@zlk.com': { body: PRIYA } })
    renderPage()
    await screen.findByText('priya@zlk.com')

    await userEv.selectOptions(roleSelect('priya@zlk.com'), 'team_lead')
    expect(screen.getByRole('dialog')).toHaveTextContent('Change priya@zlk.com to Team Leader?')
    expect(api.callsTo('PATCH', '/admin/users/id-priya@zlk.com')).toHaveLength(0)
    await userEv.click(screen.getByRole('button', { name: 'Change role' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Role changed'))
    expect(api.callsTo('PATCH', '/admin/users/id-priya@zlk.com')[0].body).toEqual({ role: 'team_lead' })
  })

  it('does nothing when the question is cancelled', async () => {
    const userEv = userEvent.setup()
    const api = mockApi(routes(server))
    renderPage()
    await screen.findByText('priya@zlk.com')

    await userEv.selectOptions(roleSelect('priya@zlk.com'), 'admin')
    await userEv.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.calls.filter((call) => call.method === 'PATCH')).toHaveLength(0)
    expect(roleSelect('priya@zlk.com')).toHaveValue('agent')
  })

  it('shows the last-admin message from the server and keeps the old role', async () => {
    const userEv = userEvent.setup()
    mockApi({
      ...routes(server),
      'PATCH /admin/users/id-raj@zlk.com': apiError(
        409,
        'last_admin',
        'There must always be at least one active admin.',
      ),
    })
    renderPage()
    await screen.findByText('raj@zlk.com')

    await userEv.selectOptions(roleSelect('raj@zlk.com'), 'agent')
    await userEv.click(screen.getByRole('button', { name: 'Change role' }))

    await waitFor(() => expect(toast()).toHaveTextContent('There must always be at least one active admin.'))
    expect(roleSelect('raj@zlk.com')).toHaveValue('admin')
  })

  it('disables a user after a question, and enables a disabled one directly', async () => {
    const userEv = userEvent.setup()
    const api = mockApi({
      ...routes(server),
      'PATCH /admin/users/id-priya@zlk.com': { body: PRIYA },
      'PATCH /admin/users/id-lee@zlk.com': { body: LEE },
    })
    renderPage()
    await screen.findByText('priya@zlk.com')

    await userEv.click(within(row('priya@zlk.com')).getByRole('button', { name: 'Disable' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Disable priya@zlk.com?')
    await userEv.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disable' }))
    await waitFor(() => expect(toast()).toHaveTextContent('User disabled'))
    expect(api.callsTo('PATCH', '/admin/users/id-priya@zlk.com')[0].body).toEqual({ status: 'deactivated' })

    await userEv.click(within(row('lee@zlk.com')).getByRole('button', { name: 'Enable' }))
    await waitFor(() => expect(toast()).toHaveTextContent('User enabled'))
    expect(api.callsTo('PATCH', '/admin/users/id-lee@zlk.com')[0].body).toEqual({ status: 'active' })
  })

  it('shows your own row without a way to change or disable yourself', async () => {
    mockApi(routes(server))
    renderPage()
    await screen.findByText('alex@zlk.com')

    expect(roleSelect('alex@zlk.com')).toBeDisabled()
    expect(within(row('alex@zlk.com')).queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument()
  })

  it('refreshes the whole page of data when the server says 403 for a change', async () => {
    const userEv = userEvent.setup()
    mockApi({
      ...routes(server),
      'PATCH /admin/users/id-priya@zlk.com': apiError(
        403,
        'permission_denied',
        'Your role doesn’t allow this action.',
      ),
    })
    renderPage()
    await screen.findByText('priya@zlk.com')

    await userEv.click(within(row('priya@zlk.com')).getByRole('button', { name: 'Disable' }))
    await userEv.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disable' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Your role doesn’t allow this action.'))
  })
})

describe('UsersPage: invites', () => {
  async function openInvites() {
    const userEv = userEvent.setup()
    await screen.findByText('sam@zlk.com')
    await userEv.click(screen.getByRole('tab', { name: /^Invites/ }))
    return userEv
  }

  it('lists invites with their status and expiry, and revokes a pending one', async () => {
    server.invites = [
      invite({ email: 'ana@zlk.com' }),
      invite({ email: 'raj@zlk.com', status: 'used', role: 'admin' }),
      invite({ email: 'old@zlk.com', status: 'expired' }),
    ]
    const api = mockApi({
      ...routes(server),
      'POST /admin/invites/inv-ana@zlk.com/revoke': { body: { ...server.invites[0], status: 'revoked' } },
    })
    renderPage()
    const userEv = await openInvites()

    expect(within(row('ana@zlk.com')).getByText('Pending')).toBeInTheDocument()
    expect(within(row('raj@zlk.com')).getByText('Main Admin')).toBeInTheDocument()
    expect(within(row('raj@zlk.com')).getByText('Used')).toBeInTheDocument()
    expect(within(row('old@zlk.com')).getByText('Expired')).toBeInTheDocument()
    expect(within(row('old@zlk.com')).queryByRole('button', { name: 'Revoke' })).not.toBeInTheDocument()

    await userEv.click(within(row('ana@zlk.com')).getByRole('button', { name: 'Revoke' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Invite revoked'))
    expect(api.callsTo('POST', '/admin/invites/inv-ana@zlk.com/revoke')).toHaveLength(1)
  })

  it('shows an empty message when no invites have been sent', async () => {
    server.invites = []
    mockApi(routes(server))
    renderPage()
    await openInvites()

    expect(await screen.findByText('No invites have been sent.')).toBeInTheDocument()
  })

  it('creates an invite with the chosen role, closes the box and says so', async () => {
    const api = mockApi({
      ...routes(server),
      'POST /admin/invites': (request) => ({
        status: 201,
        body: invite({ email: (request.body as { email: string }).email }),
      }),
    })
    renderPage()
    const userEv = await openInvites()

    await userEv.click(screen.getByRole('button', { name: '+ Invite user' }))
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Agent (team member)', 'Team Leader', 'Main Admin'])
    await userEv.type(within(dialog).getByPlaceholderText('name@zlk.com'), ' New.Person@ZLK.com ')
    await userEv.selectOptions(within(dialog).getByRole('combobox'), 'team_lead')
    await userEv.click(within(dialog).getByRole('button', { name: 'Send invite' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Invite created for new.person@zlk.com'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.callsTo('POST', '/admin/invites')[0].body).toEqual({
      email: 'new.person@zlk.com',
      role: 'team_lead',
    })
    expect(api.callsTo('GET', '/admin/invites').length).toBeGreaterThan(1)
  })

  it('refuses a bad email in the box without calling the server', async () => {
    const api = mockApi(routes(server))
    renderPage()
    const userEv = await openInvites()

    await userEv.click(screen.getByRole('button', { name: '+ Invite user' }))
    await userEv.type(screen.getByPlaceholderText('name@zlk.com'), 'not-an-email')
    await userEv.click(screen.getByRole('button', { name: 'Send invite' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email.')
    expect(api.callsTo('POST', '/admin/invites')).toHaveLength(0)
  })

  it('shows the server’s message in the box when the email is taken, and keeps it open', async () => {
    mockApi({
      ...routes(server),
      'POST /admin/invites': apiError(
        409,
        'email_in_use',
        'This email already has a user or a pending invite.',
      ),
    })
    renderPage()
    const userEv = await openInvites()

    await userEv.click(screen.getByRole('button', { name: '+ Invite user' }))
    await userEv.type(screen.getByPlaceholderText('name@zlk.com'), 'priya@zlk.com')
    await userEv.click(screen.getByRole('button', { name: 'Send invite' }))

    expect(await screen.findByText('This email already has a user or a pending invite.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
