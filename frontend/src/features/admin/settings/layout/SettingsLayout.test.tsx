import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { apiError, meFor, mockApi, signedInAs } from '../../../../test/mockApi'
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
        <Route path="/admin/settings/request-types/t1" element={<StandInPage title="Request type" />} />
        <Route path="/admin/settings/sla-hours" element={<StandInPage title="SLA & hours" />} />
        <Route path="/team_leader/settings" element={<StandInPage title="Overview" />} />
        <Route path="/team_leader/settings/roles" element={<StandInPage title="Roles & permissions" />} />
        <Route path="/agent" element={<StandInPage title="Agent home" />} />
      </Route>
    </Routes>,
    { route },
  )
}

const nav = () => screen.getByRole('navigation', { name: 'Main' })
const groupButton = (name: RegExp) => within(nav()).getByRole('button', { name })
const subs = () => within(screen.getByTestId('nav-subs'))
const page = (title: string) => screen.findByRole('heading', { level: 1, name: title })

describe('SettingsLayout for a Main Admin', () => {
  beforeEach(() => {
    mockApi(signedInAs('admin'))
  })

  it('puts the reference theme on the outermost wrapper, around the sidebar, the page and the toast', async () => {
    renderLayout()
    await page('Users')

    const root = nav().parentElement as HTMLElement
    expect(root).toHaveClass(referenceTheme.root)
    expect(screen.getByRole('main').parentElement).toBe(root)
    expect(screen.getByTestId('toast').parentElement).toBe(root)
  })

  it('shows the groups this role may see, and who is signed in, from GET /me', async () => {
    renderLayout()
    await page('Users')

    expect(within(nav()).getByText('LK Ticket Hub')).toBeInTheDocument()
    for (const name of [/^Requests/, /^Review/, /^Analytics/, /^Settings/]) {
      expect(groupButton(name)).toBeInTheDocument()
    }
    expect(within(nav()).getByText('Alex Tan')).toBeInTheDocument()
    expect(within(nav()).getByText(/^Main Admin ·/)).toBeInTheDocument()
  })

  it('opens the Settings group and highlights the current page, with all four Settings links', async () => {
    renderLayout()
    await page('Users')

    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'true')
    expect(subs().getByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page')
    for (const name of ['Roles & permissions', 'Request types', 'SLA & hours']) {
      expect(subs().getByRole('link', { name })).not.toHaveAttribute('aria-current')
    }
  })

  it('moves to another Settings page from the sidebar and scrolls to the top', async () => {
    const user = userEvent.setup()
    renderLayout()
    await page('Users')

    await user.click(subs().getByRole('link', { name: 'Roles & permissions' }))

    expect(await page('Roles & permissions')).toBeInTheDocument()
    expect(subs().getByRole('link', { name: 'Roles & permissions' })).toHaveAttribute('aria-current', 'page')
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('keeps Request types highlighted on the request type edit page', async () => {
    renderLayout('/admin/settings/request-types/t1')
    await page('Request type')

    expect(subs().getByRole('link', { name: 'Request types' })).toHaveAttribute('aria-current', 'page')
  })

  it('opens one group at a time and closes the open one on a second click', async () => {
    const user = userEvent.setup()
    renderLayout()
    await page('Users')

    await user.click(groupButton(/^Review/))
    expect(groupButton(/^Review/)).toHaveAttribute('aria-expanded', 'true')
    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'false')
    expect(subs().getByRole('link', { name: /^Queue/ })).toBeInTheDocument()

    await user.click(groupButton(/^Review/))
    expect(groupButton(/^Review/)).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('nav-subs')).not.toBeInTheDocument()
  })

  it('does nothing when a placeholder link is clicked', async () => {
    const user = userEvent.setup()
    renderLayout()
    await page('Users')
    await user.click(groupButton(/^Requests/))

    await user.click(subs().getByRole('link', { name: 'All requests' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(groupButton(/^Requests/)).toHaveAttribute('aria-expanded', 'true')
  })

  it('starts again with Settings open when you move to another page', async () => {
    const user = userEvent.setup()
    renderLayout()
    await page('Users')
    await user.click(groupButton(/^Review/))
    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'false')

    await user.click(screen.getByRole('link', { name: 'go to roles' }))

    expect(groupButton(/^Settings/)).toHaveAttribute('aria-expanded', 'true')
    expect(subs().getByRole('link', { name: 'Roles & permissions' })).toHaveAttribute('aria-current', 'page')
  })

  it('shows the placeholder counts: on a closed group, and on a link when its group is open', async () => {
    const user = userEvent.setup()
    renderLayout()
    await page('Users')

    expect(within(groupButton(/^Review/)).getByText('1')).toBeInTheDocument()

    await user.click(groupButton(/^Review/))
    expect(within(groupButton(/^Review/)).queryByText('1')).not.toBeInTheDocument()
    expect(within(subs().getByRole('link', { name: /^Queue/ })).getByText('1')).toBeInTheDocument()
  })

  it('shows a "← System status" link to the left of "Sign-in screens"; the sidebar has no such link', async () => {
    renderLayout()
    await page('Users')

    const back = screen.getByRole('link', { name: '← System status' })
    const signIn = screen.getByRole('link', { name: 'Sign-in screens' })
    expect(back).toHaveAttribute('href', '/system-status')
    expect(back.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(nav()).queryByRole('link', { name: /System status/ })).not.toBeInTheDocument()
  })

  it('no longer has a "View as" switch: the role comes from the server', async () => {
    renderLayout()
    await page('Users')

    expect(screen.queryByRole('group', { name: 'View as role' })).not.toBeInTheDocument()
    expect(screen.queryByText('View as')).not.toBeInTheDocument()
  })

  it.each([
    ['/admin/settings/users', 'Settings › Users (W6a · E1)'],
    ['/admin/settings/roles', 'Settings › Roles & permissions (W6b · E1)'],
    ['/admin/settings/request-types', 'Settings › Request types (W7 · E2, E3)'],
    ['/admin/settings/request-types/t1', 'Settings › Request type (W7 · E2)'],
    ['/admin/settings/sla-hours', 'Settings › SLA & hours (W8 · E4)'],
  ])('shows the right strip text on %s', async (route, expected) => {
    renderLayout(route)
    await screen.findByRole('heading', { level: 1 })

    expect(screen.getByText(/Preview for approval/).parentElement).toHaveTextContent(expected)
  })

  it('does nothing when "Sign out" or "Sign-in screens" is clicked', async () => {
    const user = userEvent.setup()
    renderLayout()
    await page('Users')

    await user.click(within(nav()).getByRole('link', { name: 'Sign out' }))
    await user.click(screen.getByRole('link', { name: 'Sign-in screens' }))

    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
  })
})

describe('SettingsLayout shows each role only what its permissions allow', () => {
  it('Team Leader: Settings has Roles, Request types and SLA, but not Users', async () => {
    mockApi(signedInAs('team_lead'))
    renderLayout('/admin/settings/roles')
    await page('Roles & permissions')

    expect(within(nav()).getByText(/^Team Leader ·/)).toBeInTheDocument()
    expect(subs().queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
    for (const name of ['Roles & permissions', 'Request types', 'SLA & hours']) {
      expect(subs().getByRole('link', { name })).toBeInTheDocument()
    }
  })

  it('Team Leader opening the Users address by hand is sent to the Team Leader home, not the page', async () => {
    mockApi(signedInAs('team_lead'))
    renderLayout('/admin/settings/users')

    expect(await page('Overview')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Users' })).not.toBeInTheDocument()
    expect(screen.getByText(/Preview for approval/).parentElement).toHaveTextContent('Settings › Overview')
  })

  it('Team Leader links use /team_leader/settings, and Overview is the first Settings link', async () => {
    mockApi(signedInAs('team_lead'))
    renderLayout('/team_leader/settings')
    await page('Overview')

    expect(
      subs()
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Overview', 'Roles & permissions', 'Request types', 'SLA & hours', 'Approvals'])
    expect(subs().getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/team_leader/settings')
    expect(subs().getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
    expect(subs().getByRole('link', { name: 'Roles & permissions' })).toHaveAttribute(
      'href',
      '/team_leader/settings/roles',
    )
  })

  it('a Main Admin sent to the Team Leader home goes back to the Users page', async () => {
    mockApi(signedInAs('admin'))
    renderLayout('/team_leader/settings')

    expect(await page('Users')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Overview' })).not.toBeInTheDocument()
    expect(subs().queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument()
  })

  it('Agent: only Requests in the menu, and every Settings address sends them to the Agent home', async () => {
    mockApi(signedInAs('agent'))
    for (const address of ['/admin/settings/roles', '/admin/settings/users', '/team_leader/settings']) {
      const view = renderLayout(address)

      expect(await page('Agent home')).toBeInTheDocument()
      expect(groupButton(/^Requests/)).toBeInTheDocument()
      for (const name of [/^Review/, /^Analytics/, /^Settings/]) {
        expect(within(nav()).queryByRole('button', { name })).not.toBeInTheDocument()
      }
      expect(within(nav()).getByText('Priya Nair')).toBeInTheDocument()
      expect(screen.getByText(/Preview for approval/).parentElement).toHaveTextContent('Agent › Home')
      view.unmount()
    }
  })

  it('a pending user has no menu and no access', async () => {
    mockApi({
      'GET /me': {
        body: {
          ...(meFor('agent').body as object),
          role: null,
          role_label: null,
          status: 'pending',
          permissions: [],
        },
      },
    })
    renderLayout()

    expect(await screen.findByText('You don’t have access to this page')).toBeInTheDocument()
    expect(within(nav()).queryAllByRole('button')).toHaveLength(0)
  })
})

describe('SettingsLayout when the account can’t be loaded', () => {
  it('shows a loading message first', () => {
    mockApi(signedInAs('admin'))
    renderLayout()

    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it('says sign-in is required on 401, shows no page and no fake user', async () => {
    mockApi({ 'GET /me': apiError(401, 'not_authenticated', 'Sign-in is not available yet.') })
    renderLayout()

    expect(await screen.findByText('Sign-in is required')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Users' })).not.toBeInTheDocument()
    expect(within(nav()).queryByText('Sign out')).not.toBeInTheDocument()
  })

  it('shows the server message on other errors, and "Try again" loads it again', async () => {
    const user = userEvent.setup()
    const routes = { 'GET /me': apiError(500, 'internal_error', 'Something went wrong on our side.') }
    const api = mockApi(routes)
    renderLayout()
    expect(await screen.findByText('Something went wrong on our side.')).toBeInTheDocument()

    Object.assign(routes, signedInAs('admin'))
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await page('Users')).toBeInTheDocument()
    expect(api.callsTo('GET', '/me').length).toBeGreaterThan(1)
  })
})
