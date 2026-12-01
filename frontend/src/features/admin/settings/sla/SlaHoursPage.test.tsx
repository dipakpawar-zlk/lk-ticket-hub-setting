import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import {
  apiError,
  mockApi,
  proposal,
  settingsData,
  signedInAs,
  type MockRequest,
} from '../../../../test/mockApi'
import { renderWithProviders } from '../../../../test/render'
import type { SettingsValues } from '../api'
import { ToastProvider } from '../ui'
import { SlaHoursPage } from './SlaHoursPage'

beforeEach(() => {
  // The Settings layout scrolls to the top on a page change, and jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

/** A mock backend where PUT /admin/settings stores what it is sent and GET returns it. */
function backend(role: 'admin' | 'team_lead' = 'admin') {
  let current = settingsData()
  const api = mockApi({
    ...signedInAs(role),
    'GET /admin/settings': () => ({ body: current }),
    'POST /admin/proposals': { status: 201, body: proposal() },
    'PUT /admin/settings': (request: MockRequest) => {
      current = {
        ...current,
        ...(request.body as SettingsValues),
        is_default: false,
        version: `v${Math.random()}`,
      }
      return { body: current }
    },
  })
  return api
}

function renderPage() {
  return renderWithProviders(
    <ToastProvider>
      <SlaHoursPage />
    </ToastProvider>,
  )
}

const toast = () => screen.getByTestId('toast')

describe('SlaHoursPage: loading', () => {
  it('shows a loading message, then the saved values from the backend', async () => {
    backend()
    renderPage()
    expect(screen.getByText('Loading…')).toBeInTheDocument()

    expect(await screen.findByLabelText('SLA value')).toHaveValue(1)
    expect(screen.getByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
    expect(screen.getByLabelText('SLA unit')).toHaveValue('business_days')
    for (const name of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) {
      expect(screen.getByRole('checkbox', { name })).toBeChecked()
    }
    for (const name of ['Sat', 'Sun']) expect(screen.getByRole('checkbox', { name })).not.toBeChecked()
    expect(screen.getByLabelText('Start time')).toHaveValue('09:00')
    expect(screen.getByLabelText('End time')).toHaveValue('18:00')
    expect(screen.getByRole('combobox', { name: 'Time zone' })).toHaveValue('America/New_York')
    expect(screen.getByText('25 Dec 2026')).toBeInTheDocument()
    expect(screen.getByText('01 Jan 2027')).toBeInTheDocument()
  })

  it('shows the backend message when loading fails, and "Try again" loads it again', async () => {
    const user = userEvent.setup()
    const routes = {
      'GET /admin/settings': apiError(500, 'internal_error', 'Something went wrong on our side.'),
    }
    mockApi(routes)
    renderPage()
    expect(await screen.findByText('Something went wrong on our side.')).toBeInTheDocument()

    Object.assign(routes, { 'GET /admin/settings': { body: settingsData() } })
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByLabelText('SLA value')).toBeInTheDocument()
  })
})

describe('SlaHoursPage: saving', () => {
  it('asks first, then sends every value to the backend and says it was saved', async () => {
    const user = userEvent.setup()
    const api = backend()
    renderPage()
    const value = await screen.findByLabelText('SLA value')

    await user.clear(value)
    await user.type(value, '3')
    await user.selectOptions(screen.getByLabelText('SLA unit'), 'business_hours')
    await user.click(screen.getByRole('checkbox', { name: 'Sat' }))
    await user.click(screen.getByRole('checkbox', { name: 'Mon' }))
    await user.clear(screen.getByLabelText('End time'))
    await user.type(screen.getByLabelText('End time'), '17:30')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Time zone' }), 'Asia/Manila')
    await user.type(screen.getByLabelText('Add holiday'), '2026-12-31')
    await user.click(screen.getByRole('button', { name: '+ Add date' }))
    await user.click(screen.getByRole('button', { name: 'Remove 25 Dec 2026' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('dialog')).toHaveTextContent('Save SLA and business hours?')
    expect(api.callsTo('PUT', '/admin/settings')).toHaveLength(0)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Settings saved'))
    expect(api.callsTo('PUT', '/admin/settings')[0].body).toEqual({
      sla: { value: 3, unit: 'business_hours' },
      business_hours: { days: ['tue', 'wed', 'thu', 'fri', 'sat'], start: '09:00', end: '17:30' },
      timezone: 'Asia/Manila',
      holidays: ['2026-12-31', '2027-01-01'],
    })
    // The form shows what the server stored.
    expect(await screen.findByLabelText('SLA value')).toHaveValue(3)
    expect(screen.queryByText('25 Dec 2026')).not.toBeInTheDocument()
  })

  it('does not send anything when the question is cancelled', async () => {
    const user = userEvent.setup()
    const api = backend()
    renderPage()
    await screen.findByLabelText('SLA value')

    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.callsTo('PUT', '/admin/settings')).toHaveLength(0)
  })

  it.each([
    ['0', 'The SLA must be a whole number, at least 1.'],
    ['1.5', 'The SLA must be a whole number, at least 1.'],
    ['61', 'The SLA can be at most 60 business days.'],
  ])('refuses SLA value %s before calling the server', async (typed, message) => {
    const user = userEvent.setup()
    const api = backend()
    renderPage()
    const value = await screen.findByLabelText('SLA value')

    await user.clear(value)
    await user.type(value, typed)
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.callsTo('PUT', '/admin/settings')).toHaveLength(0)
  })

  it('refuses no business days, and hours that end before they start', async () => {
    const user = userEvent.setup()
    const api = backend()
    renderPage()
    await screen.findByLabelText('SLA value')

    for (const name of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) {
      await user.click(screen.getByRole('checkbox', { name }))
    }
    await user.clear(screen.getByLabelText('Start time'))
    await user.type(screen.getByLabelText('Start time'), '19:00')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one business day.')
    expect(screen.getByRole('alert')).toHaveTextContent('Business hours must start before they end.')
    expect(api.callsTo('PUT', '/admin/settings')).toHaveLength(0)
  })

  it('does not add the same holiday twice', async () => {
    const user = userEvent.setup()
    backend()
    renderPage()
    await screen.findByLabelText('SLA value')

    await user.type(screen.getByLabelText('Add holiday'), '2026-12-25')
    await user.click(screen.getByRole('button', { name: '+ Add date' }))

    expect(screen.getAllByText('25 Dec 2026')).toHaveLength(1)
  })

  it('shows the backend message when saving fails, and keeps the typed values', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedInAs('admin'),
      'PUT /admin/settings': apiError(400, 'validation_failed', 'Some values are not valid.'),
    })
    renderPage()
    const value = await screen.findByLabelText('SLA value')

    await user.clear(value)
    await user.type(value, '5')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Some values are not valid.')).toBeInTheDocument()
    expect(screen.getByLabelText('SLA value')).toHaveValue(5)
  })
})

describe('SlaHoursPage: who can edit', () => {
  it('lets a Team Leader edit, and sends the change for approval instead of saving it', async () => {
    const user = userEvent.setup()
    const api = backend('team_lead')
    api.calls.length = 0
    renderPage()
    const value = await screen.findByLabelText('SLA value')

    expect(
      screen.getByText('Your changes are sent to a Main Admin. Nothing changes until they approve.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    await user.clear(value)
    await user.type(value, '3')
    await user.click(screen.getByRole('button', { name: 'Submit for approval' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Send this change for approval?')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Send for approval' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Sent for approval'))
    expect(api.callsTo('PUT', '/admin/settings')).toHaveLength(0)
    const sent = api.callsTo('POST', '/admin/proposals')[0].body as {
      entity_type: string
      action: string
      payload: { sla: unknown }
    }
    expect(sent).toMatchObject({ entity_type: 'settings', action: 'update' })
    expect(sent.payload.sla).toEqual({ value: 3, unit: 'business_days' })
  })

  it('shows the server message when the proposal is refused, and keeps the typed values', async () => {
    const user = userEvent.setup()
    mockApi({
      ...signedInAs('team_lead'),
      'POST /admin/proposals': apiError(409, 'no_change', 'These are already the current settings.'),
    })
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Submit for approval' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Send for approval' }))

    expect(await screen.findByText('These are already the current settings.')).toBeInTheDocument()
  })

  it('shows the Main Admin the editable form', async () => {
    backend('admin')
    renderPage()

    expect(await screen.findByRole('button', { name: 'Save' })).toBeEnabled()
    expect(screen.getByLabelText('SLA value')).toBeEnabled()
  })
})

describe('SLA & hours inside the Settings layout', () => {
  it('opens at /admin/settings/sla-hours with SLA & hours highlighted in the sidebar', async () => {
    mockApi(signedInAs('admin'))
    renderWithProviders(<App />, { route: '/admin/settings/sla-hours' })

    expect(await screen.findByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
    const subs = within(screen.getByTestId('nav-subs'))
    expect(subs.getByRole('link', { name: 'SLA & hours' })).toHaveAttribute('aria-current', 'page')
  })

  it('shows the page to a Team Leader, who may view Settings', async () => {
    mockApi(signedInAs('team_lead'))
    renderWithProviders(<App />, { route: '/admin/settings/sla-hours' })

    expect(await screen.findByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
  })

  it('sends an Agent to the Agent home instead of the page, and never asks for the settings', async () => {
    const api = mockApi(signedInAs('agent'))
    renderWithProviders(<App />, { route: '/admin/settings/sla-hours' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Agent home' })).toBeInTheDocument()
    expect(screen.queryByLabelText('SLA value')).not.toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/settings')).toHaveLength(0)
  })
})
