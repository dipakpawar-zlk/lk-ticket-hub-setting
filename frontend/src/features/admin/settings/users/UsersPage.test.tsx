import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../../../../App'
import { renderWithProviders } from '../../../../test/render'
import { INITIAL_INVITES, type Invite } from '../data/invites'
import type { User } from '../data/users'
import { DemoContext, type DemoState, type UsersTab } from '../layout/demoContext'
import { SettingsDemoProvider } from '../layout/SettingsDemoProvider'
import { ToastProvider } from '../ui'
import { UsersPage } from './UsersPage'

beforeEach(() => {
  // The Settings layout scrolls to the top on a page change, and jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

/** The page with the reference's six sample users. */
function renderPage() {
  return render(
    <SettingsDemoProvider>
      <ToastProvider>
        <UsersPage />
      </ToastProvider>
    </SettingsDemoProvider>,
  )
}

/** The page with users of our own, to reach cases the sample data cannot show. */
function renderWithUsers(initial: User[]) {
  function Harness() {
    const [users, setUsers] = useState(initial)
    const [invites, setInvites] = useState<Invite[]>(INITIAL_INVITES)
    const [usersTab, setUsersTab] = useState<UsersTab>('users')
    const value: DemoState = {
      role: 'admin',
      setRole: () => {},
      users,
      setUsers,
      invites,
      setInvites,
      usersTab,
      setUsersTab,
      rolesTab: 'roles',
      setRolesTab: () => {},
    }
    return (
      <DemoContext.Provider value={value}>
        <ToastProvider>
          <UsersPage />
        </ToastProvider>
      </DemoContext.Provider>
    )
  }
  return render(<Harness />)
}

const rowOf = (email: string) => screen.getByRole('row', { name: new RegExp(email.replace('.', '\\.')) })
const roleSelect = (email: string) => screen.getByRole('combobox', { name: `Role for ${email}` })
const toastText = () => screen.getByRole('status')

describe('UsersPage', () => {
  it('shows the title, the description, both tabs with their counts and the six users', () => {
    renderPage()

    expect(screen.getByText('Settings')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(screen.getByText('Who can use the app, and their role.')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Users (6)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Invites (4)' })).toHaveAttribute('aria-selected', 'false')
    expect(
      within(screen.getAllByRole('row')[0])
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Email', 'Name', 'Role', 'Status', 'Action'])
    expect(screen.getAllByRole('row')).toHaveLength(7)
    expect(screen.getByText('Alex Tan (you)')).toBeInTheDocument()
    expect(
      screen.getByText(
        "New sign-ins without an invite wait here as Pending. Approve stays off until you pick a role. You can't disable yourself or the last admin.",
      ),
    ).toBeInTheDocument()
  })

  it('lists pending users first, and shows the right controls for each status', () => {
    renderPage()

    const rows = screen.getAllByRole('row').slice(1)
    expect(within(rows[0]).getAllByRole('cell')[0]).toHaveTextContent('sam.t@zlk.com')
    expect(within(rows[0]).getByText('Pending')).toBeInTheDocument()
    expect(within(rows[0]).getByRole('button', { name: 'Approve' })).toBeDisabled()
    expect(within(rowOf('priya.n@zlk.com')).getByText('Active')).toBeInTheDocument()
    expect(within(rowOf('priya.n@zlk.com')).getByRole('button', { name: 'Disable' })).toBeInTheDocument()
    // A disabled user's role is plain text, with an Enable link.
    const lee = rowOf('lee.m@zlk.com')
    expect(within(lee).getByText('Disabled')).toBeInTheDocument()
    expect(within(lee).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(lee).getByRole('button', { name: 'Enable' })).toBeInTheDocument()
  })

  it('keeps Approve off until a role is picked, then makes the user active', async () => {
    const user = userEvent.setup()
    renderPage()
    const approve = within(rowOf('sam.t@zlk.com')).getByRole('button', { name: 'Approve' })
    expect(approve).toBeDisabled()

    await user.selectOptions(roleSelect('sam.t@zlk.com'), 'admin')
    expect(approve).toBeEnabled()
    await user.click(approve)

    expect(toastText()).toHaveTextContent('sam.t@zlk.com approved as Admin')
    const sam = rowOf('sam.t@zlk.com')
    expect(within(sam).getByText('Active')).toBeInTheDocument()
    expect(roleSelect('sam.t@zlk.com')).toHaveValue('admin')
    expect(within(sam).queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument()
  })

  it('redraws like the reference: an action resets the Pick role choice of the other pending users', async () => {
    const user = userEvent.setup()
    renderWithUsers([
      { email: 'sam.t@zlk.com', name: 'Sam Torres', role: '', status: 'pending' },
      { email: 'ana.r@zlk.com', name: 'Ana Reyes', role: '', status: 'pending' },
      { email: 'alex.t@zlk.com', name: 'Alex Tan (you)', role: 'admin', status: 'active', me: true },
    ])

    // Picking a role does not redraw the page, so both choices stay.
    await user.selectOptions(roleSelect('sam.t@zlk.com'), 'agent')
    await user.selectOptions(roleSelect('ana.r@zlk.com'), 'admin')
    expect(roleSelect('sam.t@zlk.com')).toHaveValue('agent')
    expect(roleSelect('ana.r@zlk.com')).toHaveValue('admin')

    // Approving Sam redraws the page: Ana goes back to "Pick role" and her Approve is off again.
    await user.click(within(rowOf('sam.t@zlk.com')).getByRole('button', { name: 'Approve' }))
    expect(roleSelect('ana.r@zlk.com')).toHaveValue('')
    expect(within(rowOf('ana.r@zlk.com')).getByRole('button', { name: 'Approve' })).toBeDisabled()
  })

  it('asks before changing a role: Cancel keeps the old role, Change role applies the new one', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.selectOptions(roleSelect('priya.n@zlk.com'), 'admin')
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByRole('heading', { name: 'Change priya.n@zlk.com to Admin?' }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByText('They get the new permissions the next time a page loads.'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(roleSelect('priya.n@zlk.com')).toHaveValue('agent')

    await user.selectOptions(roleSelect('priya.n@zlk.com'), 'admin')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Change role' }))
    expect(toastText()).toHaveTextContent('Role changed')
    expect(roleSelect('priya.n@zlk.com')).toHaveValue('admin')
  })

  it('disables a user after a confirmation, and Enable brings them back', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(within(rowOf('kim.lo@zlk.com')).getByRole('button', { name: 'Disable' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Disable kim.lo@zlk.com?' })).toBeInTheDocument()
    expect(
      within(dialog).getByText("They're signed out and can't use the app until an admin enables them again."),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Disable' }))

    expect(toastText()).toHaveTextContent('User disabled')
    expect(within(rowOf('kim.lo@zlk.com')).getByText('Disabled')).toBeInTheDocument()

    await user.click(within(rowOf('kim.lo@zlk.com')).getByRole('button', { name: 'Enable' }))
    expect(toastText()).toHaveTextContent('User enabled')
    expect(within(rowOf('kim.lo@zlk.com')).getByText('Active')).toBeInTheDocument()
  })

  it('protects you and the last admin: no role change for yourself, no Disable for either', () => {
    renderWithUsers([
      { email: 'raj.p@zlk.com', name: 'Raj Patel', role: 'admin', status: 'active' },
      { email: 'kim.lo@zlk.com', name: 'Kim Lo', role: 'agent', status: 'active', me: true },
      { email: 'lee.m@zlk.com', name: 'Lee Mendoza', role: 'admin', status: 'disabled' },
    ])

    // Raj is the last active admin: he cannot be disabled. The disabled admin Lee does not count.
    expect(within(rowOf('raj.p@zlk.com')).queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument()
    expect(
      within(rowOf('raj.p@zlk.com')).getByTitle('You can’t disable yourself or the last admin'),
    ).toBeInTheDocument()
    // Kim is the signed-in user: her role is locked and she cannot disable herself.
    expect(roleSelect('kim.lo@zlk.com')).toBeDisabled()
    expect(roleSelect('kim.lo@zlk.com')).toHaveAttribute('title', 'You can’t change your own role')
    expect(within(rowOf('kim.lo@zlk.com')).queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument()
  })

  it('refuses to demote the last active admin and shows the reference message', async () => {
    const user = userEvent.setup()
    renderWithUsers([
      { email: 'raj.p@zlk.com', name: 'Raj Patel', role: 'admin', status: 'active' },
      { email: 'kim.lo@zlk.com', name: 'Kim Lo', role: 'agent', status: 'active', me: true },
    ])

    await user.selectOptions(roleSelect('raj.p@zlk.com'), 'agent')

    expect(toastText()).toHaveTextContent('There must always be at least one admin')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(roleSelect('raj.p@zlk.com')).toHaveValue('admin')
  })

  it('filters the rows by email, name, role or status', async () => {
    const user = userEvent.setup()
    renderPage()
    const filter = screen.getByRole('searchbox', { name: 'Filter' })

    await user.type(filter, 'PRIYA')
    expect(screen.getAllByRole('row')).toHaveLength(2)
    expect(screen.getByText('Priya Nair')).toBeInTheDocument()

    await user.clear(filter)
    await user.type(filter, 'disabled')
    expect(screen.getAllByRole('row')).toHaveLength(2)
    expect(screen.getByText('Lee Mendoza')).toBeInTheDocument()

    await user.clear(filter)
    await user.type(filter, 'nobody')
    expect(screen.getAllByRole('row')).toHaveLength(1)
  })

  it('shows the four invites on the Invites tab, and Revoke only works on pending ones', async () => {
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('tab', { name: 'Invites (4)' }))

    expect(screen.getByRole('tab', { name: 'Invites (4)' })).toHaveAttribute('aria-selected', 'true')
    const rows = screen.getAllByRole('row')
    expect(
      within(rows[0])
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Email', 'Role', 'Status', 'Expires', 'Action'])
    expect(
      rows.slice(1).map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      ),
    ).toEqual([
      ['ana.r@zlk.com', 'Agent', 'Pending', '03 Dec 2026 10:29', 'Revoke'],
      ['jo.b@zlk.com', 'Admin', 'Pending', '02 Dec 2026 16:05', 'Revoke'],
      ['raj.p@zlk.com', 'Admin', 'Used', '—', '—'],
      ['old.user@zlk.com', 'Agent', 'Expired', '20 Nov 2026 08:10', '—'],
    ])
    expect(screen.getAllByRole('button', { name: 'Revoke' })).toHaveLength(2)
    expect(
      screen.getByText(
        "Invites last 7 days [A]. The app doesn't email them yet: tell the person to sign in with Zoho using this email.",
      ),
    ).toBeInTheDocument()

    await user.click(within(rowOf('ana.r@zlk.com')).getByRole('button', { name: 'Revoke' }))

    expect(toastText()).toHaveTextContent('Invite revoked')
    expect(
      within(rowOf('ana.r@zlk.com'))
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['ana.r@zlk.com', 'Agent', 'Revoked', '—', '—'])
    expect(screen.getAllByRole('button', { name: 'Revoke' })).toHaveLength(1)
  })

  it('creates an invite from the Invite user box and puts it at the top', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('tab', { name: 'Invites (4)' }))

    await user.click(screen.getByRole('button', { name: '+ Invite user' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Invite user' })).toBeInTheDocument()
    expect(
      within(dialog).getByText(
        'They get this role the first time they sign in with Zoho using this email. The invite lasts 7 days.',
      ),
    ).toBeInTheDocument()
    await user.type(within(dialog).getByLabelText('Email'), '  New.Person@ZLK.com ')
    await user.selectOptions(within(dialog).getByLabelText('Role'), 'admin')
    await user.click(within(dialog).getByRole('button', { name: 'Send invite' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(toastText()).toHaveTextContent('Invite created for new.person@zlk.com')
    expect(screen.getByRole('tab', { name: 'Invites (5)' })).toBeInTheDocument()
    expect(
      within(screen.getAllByRole('row')[1])
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['new.person@zlk.com', 'Admin', 'Pending', '03 Dec 2026', 'Revoke'])
  })

  it('rejects a bad or repeated email in the Invite user box', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('tab', { name: 'Invites (4)' }))
    await user.click(screen.getByRole('button', { name: '+ Invite user' }))
    const dialog = screen.getByRole('dialog')
    const email = within(dialog).getByLabelText('Email')
    const send = within(dialog).getByRole('button', { name: 'Send invite' })

    await user.type(email, 'not-an-email')
    await user.click(send)
    expect(within(dialog).getByText('Enter a valid email.')).toBeInTheDocument()

    // An existing user.
    await user.clear(email)
    await user.type(email, 'priya.n@zlk.com')
    await user.click(send)
    expect(within(dialog).getByText('This email already has a user or a pending invite.')).toBeInTheDocument()

    // A pending invite.
    await user.clear(email)
    await user.type(email, 'jo.b@zlk.com')
    await user.click(send)
    expect(within(dialog).getByText('This email already has a user or a pending invite.')).toBeInTheDocument()

    // Nothing was added, and Cancel closes the box.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Invites (4)' })).toBeInTheDocument()
  })

  it('updates the user counts on the Roles page, and the Agent view does not change the page', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/admin/settings/users' })

    await user.selectOptions(roleSelect('sam.t@zlk.com'), 'agent')
    await user.click(within(rowOf('sam.t@zlk.com')).getByRole('button', { name: 'Approve' }))
    const tableBefore = screen.getByRole('table').innerHTML

    await user.click(screen.getByRole('button', { name: 'Agent' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(screen.getByRole('table').innerHTML).toBe(tableBefore)
    await user.click(screen.getByRole('button', { name: 'Admin' }))

    await user.click(
      within(screen.getByTestId('nav-subs')).getByRole('link', { name: 'Roles & permissions' }),
    )
    // Priya, Kim and the newly approved Sam are the active agents.
    expect(within(screen.getAllByRole('row')[1]).getAllByRole('cell')[3]).toHaveTextContent('3')
    expect(within(screen.getAllByRole('row')[2]).getAllByRole('cell')[3]).toHaveTextContent('2')

    await user.click(within(screen.getByTestId('nav-subs')).getByRole('link', { name: 'Users' }))
    expect(within(rowOf('sam.t@zlk.com')).getByText('Active')).toBeInTheDocument()
  })
})
