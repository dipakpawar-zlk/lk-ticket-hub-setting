import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import { mockApi, signedInAs } from '../../../../test/mockApi'
import { renderWithProviders } from '../../../../test/render'
import { ToastProvider } from '../ui'
import { RequestTypesPage } from './RequestTypesPage'

beforeEach(() => {
  // The Settings layout scrolls to the top on a page change, and jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

function renderPage() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <RequestTypesPage />
      </ToastProvider>
    </MemoryRouter>,
  )
}

const cellTexts = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent)

describe('RequestTypesPage', () => {
  it('shows the title, the description, the new-type button and the column headers', () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1, name: 'Request types' })).toBeInTheDocument()
    expect(
      screen.getByText('What agents can raise, and what each type changes in Zoho. No code changes needed.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ New request type' })).toBeInTheDocument()
    expect(
      within(screen.getAllByRole('row')[0])
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Name', 'What it does in Zoho', 'Form fields', 'Version', 'Active', ''])
  })

  it('lists the five request types in the reference order', () => {
    renderPage()

    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map(cellTexts)).toEqual([
      [
        'Address changeCustomer moved; update the Lead address',
        'Update 4 Lead fields',
        '4',
        'v3 published',
        'On',
        'Edit',
      ],
      [
        'Do Not ContactCustomer asks not to be contacted',
        'Set Lead Status = DNC',
        '0',
        'v1 published',
        'On',
        'Edit',
      ],
      ['Evidence uploadCustomer sends documents', 'Attach files to Lead', '1', 'v2 published', 'On', 'Edit'],
      [
        'Name changeCustomer legal name change',
        'Update 2 Lead fields, attach files',
        '3',
        'v2 published · Draft has changes',
        'On',
        'Edit',
      ],
      ['Phone changeNew phone number', 'Update 1 Lead field', '1', 'v1 published', 'Off', 'Edit'],
    ])
  })

  it('marks only Name change as having a draft', () => {
    renderPage()

    expect(screen.getAllByText('Draft has changes')).toHaveLength(1)
    expect(
      within(screen.getByRole('row', { name: /Name change/ })).getByText('Draft has changes'),
    ).toBeInTheDocument()
  })

  it('draws the On and Off switches but does not make them clickable', async () => {
    const user = userEvent.setup()
    renderPage()
    const table = screen.getByRole('table')

    expect(within(table).getAllByText('On')).toHaveLength(4)
    expect(within(table).getAllByText('Off')).toHaveLength(1)
    // The Edit buttons are links, so the table has no real buttons and no fields.
    expect(within(table).queryAllByRole('button')).toHaveLength(0)
    expect(within(table).queryAllByRole('checkbox')).toHaveLength(0)

    await user.click(within(table).getByText('Off'))
    expect(within(table).getAllByText('Off')).toHaveLength(1)
    expect(within(table).getAllByText('On')).toHaveLength(4)
  })

  it('shows a message when you click + New request type', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: '+ New request type' }))

    expect(screen.getByRole('status')).toHaveTextContent('Opens an empty request type')
  })

  it('points every Edit link at the edit page', () => {
    renderPage()

    const links = screen.getAllByRole('link', { name: 'Edit' })
    expect(links).toHaveLength(5)
    for (const link of links) expect(link).toHaveAttribute('href', '/admin/settings/request-types/edit')
  })
})

describe('Request types inside the Settings layout', () => {
  it('opens the edit page from Edit, keeps Request types highlighted, and the back link returns', async () => {
    mockApi(signedInAs('admin'))
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/admin/settings/request-types' })
    await screen.findByRole('heading', { level: 1, name: 'Request types' })
    const subs = () => within(screen.getByTestId('nav-subs'))
    expect(subs().getByRole('link', { name: 'Request types' })).toHaveAttribute('aria-current', 'page')

    await user.click(screen.getAllByRole('link', { name: 'Edit' })[3])

    expect(screen.getByRole('heading', { level: 1, name: 'Request type: Name change' })).toBeInTheDocument()
    expect(subs().getByRole('link', { name: 'Request types' })).toHaveAttribute('aria-current', 'page')

    await user.click(screen.getByRole('link', { name: '← Request types' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Request types' })).toBeInTheDocument()
  })

  it('shows the page to a Team Leader, who may view Settings', async () => {
    mockApi(signedInAs('team_lead'))
    renderWithProviders(<App />, { route: '/admin/settings/request-types' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Request types' })).toBeInTheDocument()
  })

  it('shows an Agent an access message instead of the page', async () => {
    mockApi(signedInAs('agent'))
    renderWithProviders(<App />, { route: '/admin/settings/request-types' })

    expect(await screen.findByText('You don’t have access to this page')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
