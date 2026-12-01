import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import { apiError, mockApi, proposal, signedInAs, typeDetail } from '../../../../test/mockApi'
import { renderWithProviders } from '../../../../test/render'
import type { TypeSummary } from '../api'
import { ToastProvider } from '../ui'
import { RequestTypesPage } from './RequestTypesPage'

beforeEach(() => {
  // The Settings layout scrolls to the top on a page change, and jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

function summary(partial: Partial<TypeSummary> & { id: string; name: string }): TypeSummary {
  return {
    key: partial.name.toLowerCase().replace(/ /g, '_'),
    description: `About ${partial.name}`,
    is_builtin: false,
    is_active: true,
    current_version: 1,
    has_draft: false,
    field_count: 2,
    actions_summary: 'Update 2 Lead fields',
    ...partial,
  }
}

const ADDRESS = summary({ id: 'a', name: 'Address change', current_version: 3, field_count: 4 })
const DNC = summary({
  id: 'd',
  name: 'Do Not Contact',
  is_active: false,
  current_version: null,
  has_draft: true,
  actions_summary: 'Set 1 fixed value',
})
const NAME = summary({ id: 'n', name: 'Name change', has_draft: true, current_version: 2 })

function show(role: 'admin' | 'team_lead', types: TypeSummary[]) {
  const api = mockApi({
    ...signedInAs(role),
    'GET /admin/request-types': { body: types },
    'POST /admin/request-types/a/deactivate': { body: typeDetail({ id: 'a' }) },
    'POST /admin/request-types/d/activate': { body: typeDetail({ id: 'd' }) },
  })
  renderWithProviders(
    <ToastProvider>
      <Routes>
        <Route path="/" element={<RequestTypesPage />} />
        <Route path="/admin/settings/request-types/:typeId" element={<h1>edit page</h1>} />
      </Routes>
    </ToastProvider>,
  )
  return api
}

const toast = () => screen.getByTestId('toast')
const row = (name: string) => screen.getByText(name).closest('tr') as HTMLElement

describe('RequestTypesPage: the list', () => {
  it('shows every type from the backend with its version, draft badge, what it does and its switch', async () => {
    show('admin', [ADDRESS, DNC, NAME])

    expect(await screen.findByText('Address change')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Request types' })).toBeInTheDocument()
    expect(within(row('Address change')).getByText(/v3 published/)).toBeInTheDocument()
    expect(within(row('Address change')).getByText('Update 2 Lead fields')).toBeInTheDocument()
    expect(within(row('Address change')).getByRole('switch')).toBeChecked()
    expect(within(row('Do Not Contact')).getByText(/Not published/)).toBeInTheDocument()
    expect(within(row('Do Not Contact')).getByText('Draft has changes')).toBeInTheDocument()
    expect(within(row('Do Not Contact')).getByRole('switch')).not.toBeChecked()
    expect(within(row('Name change')).getByText(/v2 published/)).toBeInTheDocument()
    expect(within(row('Name change')).getByText('Draft has changes')).toBeInTheDocument()
  })

  it('opens the right type from each Edit link, not always the same one', async () => {
    show('admin', [ADDRESS, DNC, NAME])
    await screen.findByText('Address change')

    const hrefs = screen.getAllByRole('link', { name: 'Edit' }).map((a) => a.getAttribute('href'))

    expect(hrefs).toEqual([
      '/admin/settings/request-types/a',
      '/admin/settings/request-types/d',
      '/admin/settings/request-types/n',
    ])
  })

  it('shows loading, an empty message, and the backend message on an error with "Try again"', async () => {
    const user = userEvent.setup()
    const routes = {
      ...signedInAs('admin'),
      'GET /admin/request-types': apiError(500, 'internal_error', 'Something went wrong on our side.'),
    }
    mockApi(routes)
    renderWithProviders(
      <ToastProvider>
        <RequestTypesPage />
      </ToastProvider>,
    )
    expect(screen.getByText('Loading…')).toBeInTheDocument()
    expect(await screen.findByText('Something went wrong on our side.')).toBeInTheDocument()

    Object.assign(routes, { 'GET /admin/request-types': { body: [] } })
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('There are no request types yet.')).toBeInTheDocument()
  })
})

describe('RequestTypesPage: turning a type on and off', () => {
  it('turns a type on straight away, with a POST to activate', async () => {
    const user = userEvent.setup()
    const api = show('admin', [DNC])
    api.calls.length = 0
    await screen.findByText('Do Not Contact')

    await user.click(within(row('Do Not Contact')).getByRole('switch'))

    await waitFor(() => expect(toast()).toHaveTextContent('Do Not Contact turned on'))
    expect(api.callsTo('POST', '/admin/request-types/d/activate')).toHaveLength(1)
  })

  it('asks before turning a type off, then posts to deactivate', async () => {
    const user = userEvent.setup()
    const api = show('admin', [ADDRESS])
    await screen.findByText('Address change')

    await user.click(within(row('Address change')).getByRole('switch'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Turn off Address change?')
    expect(api.callsTo('POST', '/admin/request-types/a/deactivate')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Turn off' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Address change turned off'))
    expect(api.callsTo('POST', '/admin/request-types/a/deactivate')).toHaveLength(1)
  })

  it('does nothing when the question is cancelled', async () => {
    const user = userEvent.setup()
    const api = show('admin', [ADDRESS])
    await screen.findByText('Address change')

    await user.click(within(row('Address change')).getByRole('switch'))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0)
  })

  it('shows the server message when a type can’t be turned on', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedInAs('admin'),
      'GET /admin/request-types': { body: [DNC] },
      'POST /admin/request-types/d/activate': apiError(
        409,
        'not_published',
        'Publish this request type before turning it on.',
      ),
    })
    renderWithProviders(
      <ToastProvider>
        <RequestTypesPage />
      </ToastProvider>,
    )
    await screen.findByText('Do Not Contact')

    await user.click(within(row('Do Not Contact')).getByRole('switch'))

    await waitFor(() => expect(toast()).toHaveTextContent('Publish this request type before turning it on.'))
  })
})

describe('RequestTypesPage: a new request type', () => {
  it('suggests a key from the name, creates the type, and opens its editor', async () => {
    const user = userEvent.setup()
    const api = mockApi({
      ...signedInAs('admin'),
      'GET /admin/request-types': { body: [] },
      'POST /admin/request-types': {
        status: 201,
        body: typeDetail({ id: 'new1', name: 'Phone change', key: 'phone_change' }),
      },
    })
    renderWithProviders(
      <ToastProvider>
        <Routes>
          <Route path="/" element={<RequestTypesPage />} />
          <Route path="/admin/settings/request-types/:typeId" element={<h1>edit page</h1>} />
        </Routes>
      </ToastProvider>,
    )
    await user.click(await screen.findByRole('button', { name: '+ New request type' }))
    const dialog = screen.getByRole('dialog')

    await user.type(within(dialog).getAllByRole('textbox')[0], 'Phone change')
    expect(within(dialog).getByLabelText('Key')).toHaveValue('phone_change')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    expect(await screen.findByRole('heading', { name: 'edit page' })).toBeInTheDocument()
    expect(api.callsTo('POST', '/admin/request-types')[0].body).toEqual({
      key: 'phone_change',
      name: 'Phone change',
      description: '',
    })
  })

  it('refuses an empty name and a bad key without calling the server', async () => {
    const user = userEvent.setup()
    const api = show('admin', [])
    await user.click(await screen.findByRole('button', { name: '+ New request type' }))
    const dialog = screen.getByRole('dialog')

    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter a name.')
    await user.type(within(dialog).getAllByRole('textbox')[0], 'X')
    await user.clear(within(dialog).getByLabelText('Key'))
    await user.type(within(dialog).getByLabelText('Key'), 'Bad Key')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    expect(within(dialog).getByRole('alert')).toHaveTextContent('The key must start with a letter')
    expect(api.callsTo('POST', '/admin/request-types')).toHaveLength(0)
  })

  it('shows the server message when the key is taken, and keeps the box open', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedInAs('admin'),
      'GET /admin/request-types': { body: [] },
      'POST /admin/request-types': apiError(409, 'key_in_use', 'That key is already used by another type.'),
    })
    renderWithProviders(
      <ToastProvider>
        <RequestTypesPage />
      </ToastProvider>,
    )
    await user.click(await screen.findByRole('button', { name: '+ New request type' }))
    await user.type(screen.getAllByRole('textbox')[0], 'Address change')
    await user.click(screen.getByRole('button', { name: 'Create' }))

    expect(await screen.findByText('That key is already used by another type.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('RequestTypesPage: a Team Leader proposes instead of changing', () => {
  function showLead(types: TypeSummary[]) {
    return mockApi({
      ...signedInAs('team_lead'),
      'GET /admin/request-types': { body: types },
      'POST /admin/proposals': { status: 201, body: proposal() },
    })
  }

  function renderList() {
    renderWithProviders(
      <ToastProvider>
        <RequestTypesPage />
      </ToastProvider>,
    )
  }

  it('shows Edit links, the New button and working switches', async () => {
    showLead([ADDRESS])
    renderList()
    await screen.findByText('Address change')

    expect(screen.getByRole('button', { name: '+ New request type' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Edit' })).toBeInTheDocument()
    expect(within(row('Address change')).getByRole('switch')).toBeEnabled()
  })

  it('sends a request to create a type for approval, and creates nothing itself', async () => {
    const user = userEvent.setup()
    const api = showLead([])
    renderList()
    await user.click(await screen.findByRole('button', { name: '+ New request type' }))
    await user.type(screen.getAllByRole('textbox')[0], 'Phone change')
    await user.click(screen.getByRole('button', { name: 'Send for approval' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Sent for approval'))
    expect(api.callsTo('POST', '/admin/request-types')).toHaveLength(0)
    expect(api.callsTo('POST', '/admin/proposals')[0].body).toEqual({
      entity_type: 'request_type',
      action: 'create',
      payload: { key: 'phone_change', name: 'Phone change', description: '' },
    })
  })

  it('asks, then sends a request to turn a type off or on for approval', async () => {
    const user = userEvent.setup()
    const api = showLead([ADDRESS, DNC])
    renderList()
    await screen.findByText('Address change')

    await user.click(within(row('Address change')).getByRole('switch'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Ask to turn off Address change?')
    await user.click(screen.getByRole('button', { name: 'Send for approval' }))
    await waitFor(() => expect(toast()).toHaveTextContent('Sent for approval'))
    await user.click(within(row('Do Not Contact')).getByRole('switch'))
    await user.click(screen.getByRole('button', { name: 'Send for approval' }))

    await waitFor(() => expect(api.callsTo('POST', '/admin/proposals')).toHaveLength(2))
    expect(api.callsTo('POST', '/admin/proposals').map((c) => c.body)).toEqual([
      { entity_type: 'request_type', action: 'deactivate', entity_id: 'a' },
      { entity_type: 'request_type', action: 'activate', entity_id: 'd' },
    ])
    const direct = api.calls.filter((c) => c.path.endsWith('/activate') || c.path.endsWith('/deactivate'))
    expect(direct).toHaveLength(0)
  })

  it('shows the server message when a proposal is refused', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedInAs('team_lead'),
      'GET /admin/request-types': { body: [DNC] },
      'POST /admin/proposals': apiError(
        409,
        'not_published',
        'Publish this request type before turning it on.',
      ),
    })
    renderList()
    await screen.findByText('Do Not Contact')

    await user.click(within(row('Do Not Contact')).getByRole('switch'))
    await user.click(screen.getByRole('button', { name: 'Send for approval' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Publish this request type before turning it on.'))
  })
})

describe('Request types inside the Settings layout', () => {
  it('opens the edit page of the chosen type, keeps Request types highlighted, and the back link returns', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedInAs('admin'),
      'GET /admin/request-types': { body: [ADDRESS, NAME] },
      'GET /admin/request-types/n': { body: typeDetail({ id: 'n', name: 'Name change' }) },
    })
    renderWithProviders(<App />, { route: '/admin/settings/request-types' })
    await screen.findByText('Address change')
    const subs = () => within(screen.getByTestId('nav-subs'))
    expect(subs().getByRole('link', { name: 'Request types' })).toHaveAttribute('aria-current', 'page')

    await user.click(screen.getAllByRole('link', { name: 'Edit' })[1])

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Request type: Name change' }),
    ).toBeInTheDocument()
    expect(subs().getByRole('link', { name: 'Request types' })).toHaveAttribute('aria-current', 'page')
    await user.click(screen.getByRole('link', { name: '← Request types' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Request types' })).toBeInTheDocument()
  })

  it('shows the page to a Team Leader, who may view Settings', async () => {
    mockApi(signedInAs('team_lead'))
    renderWithProviders(<App />, { route: '/admin/settings/request-types' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Request types' })).toBeInTheDocument()
  })

  it('sends an Agent to the Agent home instead of the page', async () => {
    const api = mockApi(signedInAs('agent'))
    renderWithProviders(<App />, { route: '/admin/settings/request-types' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Agent home' })).toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/request-types')).toHaveLength(0)
  })
})
