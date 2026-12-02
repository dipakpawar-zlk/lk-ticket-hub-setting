import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import {
  apiError,
  mockApi,
  proposal,
  proposalDetail,
  signedInAs,
  typeDetail,
  type MockRequest,
} from '../../../../test/mockApi'
import { renderWithProviders } from '../../../../test/render'
import type { Proposal, ProposalDetail } from '../api'
import { ToastProvider } from '../ui'
import { ApprovalsPage } from './ApprovalsPage'

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

const PENDING = proposal()
const APPROVED = proposal({
  id: 'p2',
  summary: 'Turn on Name change',
  entity_type: 'request_type',
  entity_id: 't1',
  action: 'activate',
  status: 'approved',
  reviewed_by: { id: 'me-admin', name: 'Alex Tan' },
  reviewed_at: '2026-12-03T10:00:00Z',
})
const REJECTED = proposal({
  id: 'p3',
  summary: 'Create request type Phone change',
  status: 'rejected',
  reviewed_by: { id: 'me-admin', name: 'Alex Tan' },
  reviewed_at: '2026-12-03T11:00:00Z',
  review_note: 'Not needed yet',
})

type Options = {
  list?: Proposal[]
  details?: Record<string, ProposalDetail>
  extra?: Parameters<typeof mockApi>[0]
}

function backend(role: 'admin' | 'team_lead', { list = [PENDING], details = {}, extra = {} }: Options = {}) {
  return mockApi({
    ...signedInAs(role),
    'GET /admin/proposals': (request: MockRequest) => {
      const status = request.query.get('status')
      return { body: status ? list.filter((p) => p.status === status) : list }
    },
    'GET /admin/proposals/p1': { body: details.p1 ?? proposalDetail() },
    'GET /admin/proposals/p2': {
      body: details.p2 ?? proposalDetail({ ...APPROVED, proposed: {}, current: null }),
    },
    ...extra,
  })
}

function renderPage() {
  return renderWithProviders(
    <ToastProvider>
      <ApprovalsPage />
    </ToastProvider>,
  )
}

const toast = () => screen.getByTestId('toast')
const dialog = () => within(screen.getByRole('dialog'))

describe('ApprovalsPage: the list', () => {
  it('shows pending proposals first, with who proposed them and when, and a Review button for the admin', async () => {
    const api = backend('admin')
    renderPage()

    expect(await screen.findByText('Change SLA and business hours')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Approvals' })).toBeInTheDocument()
    const row = screen.getByText('Change SLA and business hours').closest('tr') as HTMLElement
    expect(within(row).getByText('Kim Lo')).toBeInTheDocument()
    expect(within(row).getByText('Pending')).toBeInTheDocument()
    expect(within(row).getByText('—')).toBeInTheDocument() // not reviewed yet
    expect(within(row).getByRole('button', { name: 'Review' })).toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/proposals')[0].query.get('status')).toBe('pending')
  })

  it('filters by status and shows the reviewer and the time of each decision', async () => {
    const user = userEvent.setup()
    backend('admin', { list: [PENDING, APPROVED, REJECTED] })
    renderPage()
    await screen.findByText('Change SLA and business hours')

    await user.selectOptions(screen.getByLabelText('Show'), 'all')

    const approved = (await screen.findByText('Turn on Name change')).closest('tr') as HTMLElement
    expect(within(approved).getByText('Approved')).toBeInTheDocument()
    expect(within(approved).getByText(/Alex Tan, /)).toBeInTheDocument()
    expect(within(approved).getByRole('button', { name: 'View' })).toBeInTheDocument()
    const rejected = screen.getByText('Create request type Phone change').closest('tr') as HTMLElement
    expect(within(rejected).getByText('Rejected')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Show'), 'rejected')
    await waitFor(() => expect(screen.queryByText('Turn on Name change')).not.toBeInTheDocument())
  })

  it('says nothing is waiting when the list is empty', async () => {
    backend('admin', { list: [] })
    renderPage()

    expect(await screen.findByText('Nothing is waiting for approval.')).toBeInTheDocument()
  })

  it('shows the backend message on an error, and "Try again" loads it again', async () => {
    const user = userEvent.setup()
    const routes = {
      ...signedInAs('admin'),
      'GET /admin/proposals': apiError(500, 'internal_error', 'Something went wrong on our side.'),
    }
    mockApi(routes)
    renderPage()
    expect(await screen.findByText('Something went wrong on our side.')).toBeInTheDocument()

    Object.assign(routes, { 'GET /admin/proposals': { body: [PENDING] } })
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('Change SLA and business hours')).toBeInTheDocument()
  })

  it('shows a loading message first', () => {
    backend('admin')
    renderPage()

    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })
})

describe('ApprovalsPage: reviewing a proposal', () => {
  async function openFirst(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Review' }))
  }

  it('shows what is proposed next to what is live, and marks what changes', async () => {
    const user = userEvent.setup()
    backend('admin')
    renderPage()
    await openFirst(user)

    expect(await dialog().findByText(/Proposed by/)).toHaveTextContent('Proposed by Kim Lo')
    const table = dialog().getByRole('table')
    const sla = within(table).getByText('SLA').closest('tr') as HTMLElement
    expect(within(sla).getByText('1 business days')).toBeInTheDocument()
    expect(
      within(sla)
        .getByText(/2 business days/)
        .closest('td'),
    ).toHaveTextContent('(changed)')
    const zone = within(table).getByText('Time zone').closest('tr') as HTMLElement
    expect(zone).not.toHaveTextContent('(changed)')
  })

  it('approves with one click and says the change is live', async () => {
    const user = userEvent.setup()
    const api = backend('admin', {
      extra: { 'POST /admin/proposals/p1/approve': { body: { ...PENDING, status: 'approved' } } },
    })
    renderPage()
    await openFirst(user)

    await user.click(await dialog().findByRole('button', { name: 'Approve' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Approved. The change is now live.'))
    expect(api.callsTo('POST', '/admin/proposals/p1/approve')).toHaveLength(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the server message in the box when approving is refused, and keeps it open', async () => {
    const user = userEvent.setup()
    backend('admin', {
      extra: {
        'POST /admin/proposals/p1/approve': apiError(
          400,
          'publish_validation_failed',
          'This request type can’t be published yet.',
        ),
      },
    })
    renderPage()
    await openFirst(user)

    await user.click(await dialog().findByRole('button', { name: 'Approve' }))

    expect(await dialog().findByText('This request type can’t be published yet.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('warns when the proposal is out of date and does not allow approving it', async () => {
    const user = userEvent.setup()
    backend('admin', { details: { p1: proposalDetail({ stale: true }) } })
    renderPage()
    await openFirst(user)

    expect(await dialog().findByText('This changed after the proposal was made')).toBeInTheDocument()
    expect(dialog().getByRole('button', { name: 'Approve' })).toBeDisabled()
    expect(dialog().getByRole('button', { name: 'Reject…' })).toBeEnabled()
  })

  it('needs a reason to reject, then sends it', async () => {
    const user = userEvent.setup()
    const api = backend('admin', {
      extra: { 'POST /admin/proposals/p1/reject': { body: { ...PENDING, status: 'rejected' } } },
    })
    renderPage()
    await openFirst(user)

    await user.click(await dialog().findByRole('button', { name: 'Reject…' }))
    await user.click(dialog().getByRole('button', { name: 'Reject proposal' }))
    expect(dialog().getByRole('alert')).toHaveTextContent('Give a reason')
    expect(api.callsTo('POST', '/admin/proposals/p1/reject')).toHaveLength(0)
    await user.type(dialog().getByLabelText('Reason for rejecting'), '  Not now  ')
    await user.click(dialog().getByRole('button', { name: 'Reject proposal' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Proposal rejected'))
    expect(api.callsTo('POST', '/admin/proposals/p1/reject')[0].body).toEqual({ reason: 'Not now' })
  })

  it('shows the decision, who made it, when, and the reason for a decided proposal, with no buttons', async () => {
    const user = userEvent.setup()
    backend('admin', {
      list: [REJECTED],
      details: {},
      extra: {
        'GET /admin/proposals/p3': { body: proposalDetail({ ...REJECTED }) },
      },
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Show'), 'rejected')

    await user.click(await screen.findByRole('button', { name: 'View' }))

    expect(await dialog().findByText(/Reason: Not needed yet/)).toBeInTheDocument()
    expect(dialog().getByText(/Rejected by/)).toHaveTextContent('Alex Tan')
    expect(dialog().queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(dialog().queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument()
  })

  it('describes a request-type proposal and links to the type', async () => {
    const user = userEvent.setup()
    const draft = {
      fields: [{ key: 'a', label: 'First name', input: 'text' }],
      actions: [{ kind: 'update_field', from: 'a', zoho_field: 'First_Name' }],
    }
    const detail = proposalDetail({
      summary: 'Save draft of Name change',
      entity_type: 'request_type',
      entity_id: 't1',
      action: 'save_draft',
      proposed: { name: 'Name change', description: '', definition: draft },
      current: { draft: null, current_definition: typeDetail().current_definition },
    })
    backend('admin', { list: [{ ...PENDING, summary: detail.summary }], details: { p1: detail } })
    renderPage()
    await openFirst(user)

    expect(await dialog().findByText('Form field: First name (text)')).toBeInTheDocument()
    expect(dialog().getByText('Write "a" to First_Name')).toBeInTheDocument()
    expect(dialog().getByText('Write "street" to Street')).toBeInTheDocument() // what is live now
    expect(dialog().getByRole('link', { name: 'Open the request type' })).toHaveAttribute(
      'href',
      '/admin/settings/request-types/t1',
    )
  })
})

describe('ApprovalsPage: a Team Leader', () => {
  it('sees the changes they proposed, can only view them, and can withdraw a pending one', async () => {
    const user = userEvent.setup()
    const api = backend('team_lead', {
      extra: { 'POST /admin/proposals/p1/withdraw': { body: { ...PENDING, status: 'withdrawn' } } },
    })
    renderPage()
    expect(
      await screen.findByText('The changes you proposed, and what the Main Admin decided.'),
    ).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'View' }))
    expect(dialog().queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
    expect(dialog().queryByRole('button', { name: 'Reject…' })).not.toBeInTheDocument()
    await user.click(await dialog().findByRole('button', { name: 'Withdraw' }))

    await waitFor(() => expect(toast()).toHaveTextContent('Proposal withdrawn'))
    expect(api.callsTo('POST', '/admin/proposals/p1/withdraw')).toHaveLength(1)
    expect(api.callsTo('POST', '/admin/proposals/p1/approve')).toHaveLength(0)
  })

  it('has no Withdraw button on somebody else’s proposal', async () => {
    const user = userEvent.setup()
    backend('team_lead', {
      details: { p1: proposalDetail({ proposed_by: { id: 'someone-else', name: 'Raj Patel' } }) },
    })
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'View' }))

    expect(await dialog().findByText(/Proposed by/)).toBeInTheDocument()
    expect(dialog().queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument()
  })
})

describe('Approvals inside the Settings layout', () => {
  it.each(['admin', 'team_lead'] as const)('is in the menu for a %s and opens the page', async (role) => {
    backend(role)
    renderWithProviders(<App />, { route: '/admin/settings/approvals' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Approvals' })).toBeInTheDocument()
    const subs = within(screen.getByTestId('nav-subs'))
    expect(subs.getByRole('link', { name: 'Approvals' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText(/Preview for approval/).parentElement).toHaveTextContent('Settings › Approvals')
  })

  it('sends an Agent to the Agent home, with no Approvals link and no request for proposals', async () => {
    const api = mockApi(signedInAs('agent'))
    renderWithProviders(<App />, { route: '/admin/settings/approvals' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Agent home' })).toBeInTheDocument()
    expect(api.callsTo('GET', '/admin/proposals')).toHaveLength(0)
    expect(screen.queryByRole('link', { name: 'Approvals' })).not.toBeInTheDocument()
  })
})
