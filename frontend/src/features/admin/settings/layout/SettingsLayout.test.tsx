import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '../../../../test/render'
import referenceTheme from './referenceTheme.module.css'
import { SettingsLayout } from './SettingsLayout'

beforeEach(() => {
  // jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

/** A bare stand-in for a Settings page. These tests are about the layout around it, not the page itself. */
function StandInPage({ title }: { title: string }) {
  return <h1>{title}</h1>
}

function renderLayout(route = '/admin/settings/users') {
  return renderWithProviders(
    <Routes>
      <Route element={<SettingsLayout />}>
        <Route
          path="/admin/settings/users"
          element={
            <>
              <StandInPage title="Users" />
              <Link to="/admin/settings/roles">go to roles</Link>
            </>
          }
        />
        <Route path="/admin/settings/roles" element={<StandInPage title="Roles & permissions" />} />
        <Route path="/admin/settings/request-types" element={<StandInPage title="Request types" />} />
        <Route path="/admin/settings/request-types/edit" element={<StandInPage title="Request type" />} />
        <Route path="/admin/settings/sla-hours" element={<StandInPage title="SLA & hours" />} />
      </Route>
    </Routes>,
    { route },
  )
}

const nav = () => screen.getByRole('navigation', { name: 'Main' })
const groupButton = (name: RegExp) => within(nav()).getByRole('button', { name })
const subs = () => within(screen.getByTestId('nav-subs'))

describe('SettingsLayout', () => {
  it('puts the reference theme on the outermost wrapper, around the sidebar, the page and the toast', () => {
    renderLayout()

    const root = nav().parentElement as HTMLElement
    expect(root).toHaveClass(referenceTheme.root)
    expect(screen.getByRole('main').parentElement).toBe(root)
    expect(screen.getByRole('status').parentElement).toBe(root)
    expect(screen.getByRole('status')).toBeEmptyDOMElement() // the toast exists, empty, until a message arrives
  })

  it('shows the brand, the four groups for an admin, and the admin at the bottom', () => {
    renderLayout()

    expect(within(nav()).getByText('LK Ticket Hub')).toBeInTheDocument()
    expect(within(nav()).getByText('Service requests')).toBeInTheDocument()
    for (const name of [/^Requests/, /^Review/, /^Analytics/, /^Settings/]) {
      expect(groupButton(name)).toBeInTheDocument()
    }
    expect(within(nav()).getByText('Alex Tan')).toBeInTheDocument()
    expect(within(nav()).getByText(/^Admin ·/)).toBeInTheDocument()
  })

  it('opens the Settings group and highlights the current page', () => {
    renderLayout()

    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'true')
    expect(groupButton(/^Requests/)).toHaveAttribute('aria-expanded', 'false')
    expect(subs().getByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page')
    for (const name of ['Roles & permissions', 'Request types', 'SLA & hours']) {
      expect(subs().getByRole('link', { name })).not.toHaveAttribute('aria-current')
    }
  })

  it('moves to another Settings page from the sidebar and scrolls to the top', async () => {
    const user = userEvent.setup()
    renderLayout()

    await user.click(subs().getByRole('link', { name: 'Roles & permissions' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Roles & permissions' })).toBeInTheDocument()
    expect(subs().getByRole('link', { name: 'Roles & permissions' })).toHaveAttribute('aria-current', 'page')
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('keeps Request types highlighted on the request type edit page', () => {
    renderLayout('/admin/settings/request-types/edit')

    expect(subs().getByRole('link', { name: 'Request types' })).toHaveAttribute('aria-current', 'page')
  })

  it('opens one group at a time and closes the open one on a second click', async () => {
    const user = userEvent.setup()
    renderLayout()

    await user.click(groupButton(/^Requests/))
    expect(groupButton(/^Requests/)).toHaveAttribute('aria-expanded', 'true')
    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'false')
    expect(subs().getByRole('link', { name: 'New request' })).toBeInTheDocument()
    expect(subs().getByRole('link', { name: 'All requests' })).toBeInTheDocument()
    expect(subs().queryByRole('link', { name: 'My requests' })).not.toBeInTheDocument()

    await user.click(groupButton(/^Requests/))
    expect(groupButton(/^Requests/)).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('nav-subs')).not.toBeInTheDocument()
  })

  it('does nothing when a placeholder link is clicked', async () => {
    const user = userEvent.setup()
    renderLayout()
    await user.click(groupButton(/^Requests/))

    await user.click(subs().getByRole('link', { name: 'All requests' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(groupButton(/^Requests/)).toHaveAttribute('aria-expanded', 'true')
  })

  it('starts again with Settings open when you move to another page', async () => {
    const user = userEvent.setup()
    renderLayout()
    await user.click(groupButton(/^Requests/))
    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'false')

    await user.click(screen.getByRole('link', { name: 'go to roles' }))

    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'true')
    expect(subs().getByRole('link', { name: 'Roles & permissions' })).toHaveAttribute('aria-current', 'page')
  })

  it('shows the counts: on a closed group, and on a link when its group is open', async () => {
    const user = userEvent.setup()
    renderLayout()

    expect(within(groupButton(/^Review/)).getByText('1')).toBeInTheDocument()

    await user.click(groupButton(/^Review/))
    expect(within(groupButton(/^Review/)).queryByText('1')).not.toBeInTheDocument()
    expect(within(subs().getByRole('link', { name: /^Queue/ })).getByText('1')).toBeInTheDocument()
  })

  it('shows a "← System status" link to the left of "Sign-in screens", and the sidebar stays as approved', () => {
    renderLayout()

    const back = screen.getByRole('link', { name: '← System status' })
    const signIn = screen.getByRole('link', { name: 'Sign-in screens' })
    expect(back).toHaveAttribute('href', '/system-status')
    // "following" means Sign-in screens comes after the System status link in the page.
    expect(back.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // The link lives in the preview strip only. The reference's sidebar is unchanged.
    expect(within(nav()).queryByRole('link', { name: /System status/ })).not.toBeInTheDocument()
  })

  it('shows the preview strip with the page name and tag', () => {
    renderLayout()

    expect(screen.getByText(/Preview for approval/).parentElement).toHaveTextContent(
      'Preview for approval · made-up sample data · Settings › Users (W6a · E1)',
    )
  })

  it.each([
    ['/admin/settings/roles', 'Settings › Roles & permissions (W6b · E1)'],
    ['/admin/settings/request-types', 'Settings › Request types (W7 · E2, E3)'],
    ['/admin/settings/request-types/edit', 'Settings › Request type (W7 · E2)'],
    ['/admin/settings/sla-hours', 'Settings › SLA & hours (W8 · E4)'],
  ])('shows the right strip text on %s', (route, expected) => {
    renderLayout(route)

    expect(screen.getByText(/Preview for approval/).parentElement).toHaveTextContent(expected)
  })

  it('switches to the agent view: only Requests is left, the page stays, and it switches back', async () => {
    const user = userEvent.setup()
    renderLayout()

    await user.click(screen.getByRole('button', { name: 'Agent' }))

    expect(screen.getByRole('button', { name: 'Agent' })).toHaveAttribute('aria-pressed', 'true')
    expect(groupButton(/^Requests/)).toBeInTheDocument()
    for (const name of [/^Review/, /^Analytics/, /^Settings/]) {
      expect(within(nav()).queryByRole('button', { name })).not.toBeInTheDocument()
    }
    expect(within(nav()).getByText('Priya Nair')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()

    await user.click(groupButton(/^Requests/))
    expect(subs().getByRole('link', { name: /^My requests/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Admin' }))
    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'true')
    expect(within(nav()).getByText('Alex Tan')).toBeInTheDocument()
  })

  it('does nothing when "Sign out" or "Sign-in screens" is clicked', async () => {
    const user = userEvent.setup()
    renderLayout()

    await user.click(within(nav()).getByRole('link', { name: 'Sign out' }))
    await user.click(screen.getByRole('link', { name: 'Sign-in screens' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
  })
})
