import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import {
  apiError,
  LEAD_FIELDS,
  mockApi,
  proposal,
  signedInAs,
  typeDetail,
  type MockRequest,
} from '../../../../test/mockApi'
import { renderWithProviders } from '../../../../test/render'
import type { Definition, TypeDetail } from '../api'
import { ToastProvider } from '../ui'
import { RequestTypeEditPage } from './RequestTypeEditPage'

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

/**
 * A mock backend for one type. PUT /draft stores what it is sent, and publish turns the draft into a
 * new version, like the real one.
 */
function backend(
  role: 'admin' | 'team_lead',
  initial: TypeDetail,
  extra: Parameters<typeof mockApi>[0] = {},
) {
  let current = initial
  const api = mockApi({
    ...signedInAs(role),
    'GET /admin/request-types/t1': () => ({ body: current }),
    'PUT /admin/request-types/t1/draft': (request: MockRequest) => {
      const body = request.body as { name: string; description: string; definition: Definition }
      current = {
        ...current,
        name: body.name,
        description: body.description,
        draft: body.definition,
        has_draft: true,
        token: `tok${Math.random()}`,
      }
      return { body: current }
    },
    'POST /admin/request-types/t1/validate': { body: { ok: true, problems: [] } },
    'POST /admin/request-types/t1/publish': () => {
      const version = (current.current_version ?? 0) + 1
      current = {
        ...current,
        current_version: version,
        current_definition: current.draft,
        draft: null,
        has_draft: false,
        versions: [
          {
            version,
            published_at: '2026-12-02T10:00:00Z',
            published_by: 'x',
            field_count: 1,
            action_count: 1,
          },
          ...current.versions,
        ],
        token: `tok${Math.random()}`,
      }
      return { body: current }
    },
    ...extra,
  })
  return api
}

function renderPage() {
  return renderWithProviders(
    <ToastProvider>
      <Routes>
        <Route path="/admin/settings/request-types/:typeId" element={<RequestTypeEditPage />} />
      </Routes>
    </ToastProvider>,
    { route: '/admin/settings/request-types/t1' },
  )
}

const toast = () => screen.getByTestId('toast')

describe('RequestTypeEditPage: loading', () => {
  it('shows the chosen type: name, description, version, fields, actions and history', async () => {
    backend('admin', typeDetail())
    renderPage()
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Request type: Address change' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/v1 published/)).toBeInTheDocument()
    expect(screen.getByDisplayValue('Address change')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Customer moved')).toBeInTheDocument()
    expect(screen.getByLabelText('Label of field 1')).toHaveValue('Street')
    expect(screen.getByLabelText('Type of field 2')).toHaveValue('file')
    expect(screen.getByLabelText('Lead field of action 1')).toHaveValue('Street')
    expect(screen.getByLabelText('Form field of action 2')).toHaveValue('proof')
    const history = screen.getAllByRole('table')[0]
    expect(within(history).getByText('Live')).toBeInTheDocument()
  })

  it('starts from the draft when there is one, and says the draft is not live', async () => {
    const draft: Definition = {
      fields: [],
      actions: [{ kind: 'set_value', zoho_field: 'Lead_Status', value: '' }],
    }
    backend('admin', typeDetail({ draft, has_draft: true }))
    renderPage()

    expect(await screen.findByText(/the draft has changes that aren't live yet/)).toBeInTheDocument()
    expect(screen.getByLabelText('Lead field of action 1')).toHaveValue('Lead_Status')
    expect(screen.queryByLabelText('Label of field 1')).not.toBeInTheDocument()
  })

  it('shows the backend message when the type can’t be loaded', async () => {
    mockApi({
      ...signedInAs('admin'),
      'GET /admin/request-types/t1': apiError(404, 'not_found', 'That request type doesn’t exist.'),
    })
    renderPage()

    expect(await screen.findByText('That request type doesn’t exist.')).toBeInTheDocument()
  })
})

describe('RequestTypeEditPage: editing and saving a draft', () => {
  it('sends the whole definition to the backend and says the draft was saved', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail())
    renderPage()
    const label = await screen.findByLabelText('Label of field 1')

    expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled() // nothing changed yet
    await user.clear(label)
    await user.type(label, 'Street address')
    await user.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Draft saved'))
    const sent = api.callsTo('PUT', '/admin/request-types/t1/draft')[0].body as {
      name: string
      definition: Definition
    }
    expect(sent.name).toBe('Address change')
    expect(sent.definition.fields[0]).toMatchObject({ key: 'street', label: 'Street address', input: 'text' })
    expect(sent.definition.actions[0]).toEqual({ kind: 'update_field', from: 'street', zoho_field: 'Street' })
  })

  it('adds a field and an action, with the Lead fields from Zoho (read-only ones can’t be chosen)', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail())
    renderPage()
    await screen.findByLabelText('Label of field 1')

    await user.click(screen.getByRole('button', { name: '+ Add field' }))
    expect(screen.getByLabelText('Label of field 3')).toHaveValue('New field')
    await user.click(screen.getByRole('button', { name: '+ Update a Lead field' }))
    const select = screen.getByLabelText('Lead field of action 3')
    const created = within(select).getByRole('option', { name: /Created Time/ })
    expect(created).toBeDisabled()
    await user.selectOptions(select, 'City')
    await user.selectOptions(screen.getByLabelText('Form field of action 3'), 'field_3')
    await user.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Draft saved'))
    const sent = (api.callsTo('PUT', '/admin/request-types/t1/draft')[0].body as { definition: Definition })
      .definition
    expect(sent.fields.map((f) => f.key)).toEqual(['street', 'proof', 'field_3'])
    expect(sent.actions[2]).toEqual({ kind: 'update_field', from: 'field_3', zoho_field: 'City' })
    expect(LEAD_FIELDS).toHaveLength(4)
  })

  it('offers the Zoho picklist for a fixed value', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail())
    renderPage()
    await screen.findByLabelText('Label of field 1')

    await user.click(screen.getByRole('button', { name: '+ Set a fixed value' }))
    await user.selectOptions(screen.getByLabelText('Lead field of action 3'), 'Lead_Status')
    const value = screen.getByLabelText('Value of action 3')
    expect(
      within(value)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Pick a value', 'Open', 'Do Not Contact'])
    await user.selectOptions(value, 'Do Not Contact')
    await user.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Draft saved'))
    const sent = (api.callsTo('PUT', '/admin/request-types/t1/draft')[0].body as { definition: Definition })
      .definition
    expect(sent.actions[2]).toEqual({ kind: 'set_value', zoho_field: 'Lead_Status', value: 'Do Not Contact' })
  })

  it('keeps the actions pointing at a field when its key is renamed, and drops them when it is removed', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail())
    renderPage()
    const key = await screen.findByLabelText('Key of field 1')

    await user.clear(key)
    await user.type(key, 'street_line')
    expect(screen.getByLabelText('Form field of action 1')).toHaveValue('street_line')
    await user.click(screen.getByRole('button', { name: 'Remove field 2' }))
    expect(screen.queryByLabelText('Form field of action 2')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save draft' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Draft saved'))
    const sent = (api.callsTo('PUT', '/admin/request-types/t1/draft')[0].body as { definition: Definition })
      .definition
    expect(sent.fields.map((f) => f.key)).toEqual(['street_line'])
    expect(sent.actions).toEqual([{ kind: 'update_field', from: 'street_line', zoho_field: 'Street' }])
  })

  it('refuses a bad form before calling the server', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail())
    renderPage()
    const label = await screen.findByLabelText('Label of field 1')

    await user.clear(label)
    await user.clear(screen.getByLabelText('Key of field 2'))
    await user.type(screen.getByLabelText('Key of field 2'), 'Bad Key')
    await user.click(screen.getByRole('button', { name: 'Save draft' }))

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Every form field needs a label.')
    expect(alert).toHaveTextContent('The key "Bad Key" must start with a letter')
    expect(api.callsTo('PUT', '/admin/request-types/t1/draft')).toHaveLength(0)
  })

  it('shows the server’s field messages when it refuses the draft', async () => {
    const user = userEvent.setup()
    backend('admin', typeDetail(), {
      'PUT /admin/request-types/t1/draft': apiError(400, 'validation_failed', 'Some values are not valid.', {
        fields: [{ field: 'body.definition', message: 'Value error, Each form field needs its own key.' }],
      }),
    })
    renderPage()
    const label = await screen.findByLabelText('Label of field 1')

    await user.type(label, 'x')
    await user.click(screen.getByRole('button', { name: 'Save draft' }))

    expect(await screen.findByText(/Each form field needs its own key/)).toBeInTheDocument()
  })
})

describe('RequestTypeEditPage: checking and publishing', () => {
  it('saves the changes, then checks against Zoho and shows the green box', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail())
    renderPage()
    const label = await screen.findByLabelText('Label of field 1')

    await user.type(label, '!')
    await user.click(screen.getByRole('button', { name: 'Check against Zoho' }))

    expect(await screen.findByText('Checked against the live Zoho Lead fields')).toBeInTheDocument()
    expect(api.callsTo('PUT', '/admin/request-types/t1/draft')).toHaveLength(1)
    expect(api.callsTo('POST', '/admin/request-types/t1/validate')).toHaveLength(1)
  })

  it('lists Zoho’s problems, on the action they belong to, before publishing', async () => {
    const user = userEvent.setup()
    backend('admin', typeDetail({ draft: typeDetail().current_definition, has_draft: true }), {
      'POST /admin/request-types/t1/validate': {
        body: {
          ok: false,
          problems: [
            {
              code: 'read_only_field',
              message: 'Street can’t be written to in Zoho.',
              action_index: 0,
              zoho_field: 'Street',
            },
            { code: 'no_actions', message: 'Add at least one action.', action_index: null, zoho_field: null },
          ],
        },
      },
    })
    renderPage()
    await screen.findByLabelText('Label of field 1')

    await user.click(screen.getByRole('button', { name: 'Check against Zoho' }))

    expect(await screen.findByText('Fix these before publishing')).toBeInTheDocument()
    expect(screen.getAllByText('Street can’t be written to in Zoho.')).toHaveLength(2) // inline and in the list
    expect(screen.getByText('Add at least one action.')).toBeInTheDocument()
  })

  it('asks first, then publishes the next version and says so', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail({ draft: typeDetail().current_definition, has_draft: true }))
    renderPage()
    await screen.findByLabelText('Label of field 1')

    await user.click(screen.getByRole('button', { name: 'Publish v2' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Publish v2?')
    expect(api.callsTo('POST', '/admin/request-types/t1/publish')).toHaveLength(0)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish v2' }))

    await waitFor(() => expect(toast()).toHaveTextContent('v2 published. New requests use it.'))
    expect(api.callsTo('POST', '/admin/request-types/t1/publish')).toHaveLength(1)
    expect((await screen.findAllByText(/v2 published/)).length).toBeGreaterThan(0)
  })

  it('saves unsaved edits first and then publishes', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail())
    renderPage()
    await user.type(await screen.findByLabelText('Label of field 1'), '!')

    await user.click(screen.getByRole('button', { name: 'Publish v2' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish v2' }))

    await waitFor(() => expect(toast()).toHaveTextContent('v2 published'))
    expect(
      api.calls
        .map((c) => `${c.method} ${c.path}`)
        .filter((c) => c.includes('draft') || c.includes('publish')),
    ).toEqual(['PUT /admin/request-types/t1/draft', 'POST /admin/request-types/t1/publish'])
  })

  it('shows the problems when the server refuses to publish, and publishes nothing', async () => {
    const user = userEvent.setup()
    backend('admin', typeDetail({ draft: typeDetail().current_definition, has_draft: true }), {
      'POST /admin/request-types/t1/publish': apiError(
        400,
        'publish_validation_failed',
        'This request type can’t be published yet.',
        {
          problems: [
            {
              code: 'unknown_zoho_field',
              message: 'Nope isn’t a Lead field in Zoho.',
              action_index: 0,
              zoho_field: 'Nope',
            },
          ],
        },
      ),
    })
    renderPage()
    await screen.findByLabelText('Label of field 1')

    await user.click(screen.getByRole('button', { name: 'Publish v2' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish v2' }))

    expect(await screen.findByText('Fix these before publishing')).toBeInTheDocument()
    expect(screen.getAllByText('Nope isn’t a Lead field in Zoho.').length).toBeGreaterThan(0)
    expect(screen.getByText(/v1 published/)).toBeInTheDocument()
  })

  it('has nothing to publish when nothing changed', async () => {
    backend('admin', typeDetail())
    renderPage()
    await screen.findByLabelText('Label of field 1')

    expect(screen.getByRole('button', { name: 'Publish v2' })).toBeDisabled()
  })

  it('shows Zoho’s message and keeps editing possible when Zoho can’t be reached', async () => {
    const user = userEvent.setup()
    backend('admin', typeDetail(), {
      'GET /admin/zoho/lead-fields': apiError(
        503,
        'zoho_not_connected',
        'Your Zoho connection isn’t available yet.',
      ),
    })
    renderPage()

    expect(await screen.findByText('Zoho’s Lead fields aren’t available')).toBeInTheDocument()
    expect(screen.getByText(/Your Zoho connection isn’t available yet\./)).toBeInTheDocument()
    const lead = screen.getByLabelText('Lead field of action 1')
    expect(lead).toHaveValue('Street')
    await user.clear(lead)
    await user.type(lead, 'City')
    expect(lead).toHaveValue('City')
  })
})

describe('RequestTypeEditPage: turning the type on and off, and who may edit', () => {
  it('asks before turning an active type off, then posts to deactivate', async () => {
    const user = userEvent.setup()
    const api = backend('admin', typeDetail(), {
      'POST /admin/request-types/t1/deactivate': { body: typeDetail({ is_active: false }) },
    })
    renderPage()
    await screen.findByLabelText('Label of field 1')

    await user.click(screen.getByRole('switch'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Turn off' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Address change turned off'))
    expect(api.callsTo('POST', '/admin/request-types/t1/deactivate')).toHaveLength(1)
  })
})

describe('RequestTypeEditPage: a Team Leader proposes instead of changing', () => {
  function lead(initial: TypeDetail, extra: Parameters<typeof mockApi>[0] = {}) {
    return backend('team_lead', initial, {
      'POST /admin/proposals': { status: 201, body: proposal() },
      ...extra,
    })
  }

  it('can edit, sees the approval notice, and has no direct save, check or publish buttons', async () => {
    lead(typeDetail())
    renderPage()

    expect(
      await screen.findByText('Your changes are sent to a Main Admin. Nothing changes until they approve.'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Label of field 1')).toBeEnabled()
    for (const name of ['Save draft', 'Check against Zoho']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: /^Publish v/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Submit draft for approval' })).toBeDisabled()
  })

  it('submits the edited draft for approval and never saves it directly', async () => {
    const user = userEvent.setup()
    const api = lead(typeDetail())
    renderPage()
    const label = await screen.findByLabelText('Label of field 1')

    await user.type(label, '!')
    await user.click(screen.getByRole('button', { name: 'Submit draft for approval' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Sent for approval'))
    expect(api.callsTo('PUT', '/admin/request-types/t1/draft')).toHaveLength(0)
    const sent = api.callsTo('POST', '/admin/proposals')[0].body as {
      entity_id: string
      action: string
      payload: { definition: Definition }
    }
    expect(sent).toMatchObject({ entity_id: 't1', action: 'save_draft' })
    expect(sent.payload.definition.fields[0].label).toBe('Street!')
  })

  it('proposes publishing only when there is a saved draft and no unsaved edits', async () => {
    const user = userEvent.setup()
    const api = lead(typeDetail({ draft: typeDetail().current_definition, has_draft: true }))
    renderPage()
    const label = await screen.findByLabelText('Label of field 1')
    const propose = screen.getByRole('button', { name: 'Propose publishing v2' })
    expect(propose).toBeEnabled()

    await user.type(label, 'x')
    expect(propose).toBeDisabled()
    await user.clear(label)
    await user.type(label, 'Street')
    expect(propose).toBeEnabled()
    await user.click(propose)

    await waitFor(() => expect(toast()).toHaveTextContent('Sent for approval'))
    expect(api.callsTo('POST', '/admin/proposals')[0].body).toEqual({
      entity_type: 'request_type',
      action: 'publish',
      entity_id: 't1',
      payload: {},
    })
    expect(api.callsTo('POST', '/admin/request-types/t1/publish')).toHaveLength(0)
  })

  it('has nothing to propose publishing when there is no saved draft', async () => {
    lead(typeDetail())
    renderPage()
    await screen.findByLabelText('Label of field 1')

    expect(screen.getByRole('button', { name: 'Propose publishing v2' })).toBeDisabled()
  })

  it('lists Zoho problems when the publish proposal is refused', async () => {
    const user = userEvent.setup()
    lead(typeDetail({ draft: typeDetail().current_definition, has_draft: true }), {
      'POST /admin/proposals': apiError(400, 'publish_validation_failed', 'Fix the problems first.', {
        problems: [
          {
            code: 'unknown_zoho_field',
            message: 'Nope is not a Lead field.',
            action_index: 0,
            zoho_field: 'Nope',
          },
        ],
      }),
    })
    renderPage()
    await screen.findByLabelText('Label of field 1')

    await user.click(screen.getByRole('button', { name: 'Propose publishing v2' }))

    expect(await screen.findByText('Fix these before publishing')).toBeInTheDocument()
  })

  it('asks, then proposes turning the type off instead of doing it', async () => {
    const user = userEvent.setup()
    const api = lead(typeDetail())
    renderPage()
    await screen.findByLabelText('Label of field 1')

    await user.click(screen.getByRole('switch'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Ask to turn off Address change?')
    await user.click(screen.getByRole('button', { name: 'Send for approval' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Sent for approval'))
    expect(api.callsTo('POST', '/admin/request-types/t1/deactivate')).toHaveLength(0)
    expect(api.callsTo('POST', '/admin/proposals')[0].body).toEqual({
      entity_type: 'request_type',
      action: 'deactivate',
      entity_id: 't1',
    })
  })
})

describe('the edit page inside the Settings layout', () => {
  it('opens at /admin/settings/request-types/<id> for an Admin', async () => {
    mockApi({ ...signedInAs('admin'), 'GET /admin/request-types/t1': { body: typeDetail() } })
    renderWithProviders(<App />, { route: '/admin/settings/request-types/t1' })

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Request type: Address change' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Preview for approval/).parentElement).toHaveTextContent(
      'Settings › Request type (W7 · E2)',
    )
  })

  it('sends an Agent to the Agent home and never asks for the type', async () => {
    const api = mockApi(signedInAs('agent'))
    renderWithProviders(<App />, { route: '/admin/settings/request-types/t1' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Agent home' })).toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/request-types/t1')).toHaveLength(0)
  })
})
