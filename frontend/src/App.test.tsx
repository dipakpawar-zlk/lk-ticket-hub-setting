import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, useNavigate } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from './App'
import { apiError, EMPTY_PAGE, meFor, mockApi, signedInAs, typeDetail } from './test/mockApi'
import { renderWithProviders } from './test/render'

beforeEach(() => {
  // The Settings layout scrolls to the top on a page change, and jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  // There is no backend in a test: a signed-in Main Admin and empty lists answer the Settings calls,
  // and anything else (System status) can't be reached, as before.
  mockApi(
    {
      ...signedInAs('admin'),
      'GET /admin/users': EMPTY_PAGE,
      'GET /admin/invites': EMPTY_PAGE,
      'GET /admin/request-types/t1': { body: typeDetail({ name: 'Name change' }) },
    },
    { unknown: 'network_error' },
  )
})

const previewStrip = () => screen.queryByText(/Preview for approval/)

describe('the current layout (System status)', () => {
  it('shows System status at /system-status', async () => {
    renderWithProviders(<App />, { route: '/system-status' })

    expect(screen.getByRole('heading', { level: 1, name: 'LK Ticket Hub' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'System status' })).toBeInTheDocument()
    expect(await screen.findByText('Unreachable')).toBeInTheDocument()
    expect(previewStrip()).not.toBeInTheDocument()
  })

  it('opens the new Settings pages from the Settings link in the sidebar', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/system-status' })
    expect(screen.getByRole('link', { name: 'System status' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Settings' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
  })

  it('shows "Page not found" for an unknown address', () => {
    renderWithProviders(<App />, { route: '/nothing-here' })

    expect(screen.getByRole('heading', { level: 2, name: 'Page not found' })).toBeInTheDocument()
    expect(previewStrip()).not.toBeInTheDocument()
  })
})

describe('the Settings layout', () => {
  it.each([
    ['/admin/settings/users', 'Users'],
    ['/admin/settings/roles', 'Roles & permissions'],
    ['/admin/settings/request-types', 'Request types'],
    ['/admin/settings/request-types/t1', 'Request type: Name change'],
    ['/admin/settings/sla-hours', 'SLA & hours'],
  ])('shows %s in the Settings layout', async (route, title) => {
    renderWithProviders(<App />, { route })

    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    // The current layout's header is not there.
    expect(screen.queryByRole('heading', { level: 1, name: 'LK Ticket Hub' })).not.toBeInTheDocument()
  })

  it.each(['/admin/settings/foo', '/admin/settings/users/extra', '/admin/settings/request-types/nope/extra'])(
    'sends the unknown address %s to Users',
    async (route) => {
      renderWithProviders(<App />, { route })

      expect(await screen.findByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
      const subs = within(screen.getByTestId('nav-subs'))
      expect(subs.getByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page')
    },
  )

  it.each(['/admin/settings', '/admin/settings/'])(
    'sends %s (the old Settings address) to the new Users page',
    async (route) => {
      renderWithProviders(<App />, { route })

      expect(await screen.findByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
      expect(previewStrip()).toBeInTheDocument()
      const subs = within(screen.getByTestId('nav-subs'))
      expect(subs.getByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page')
      // The old Settings page is gone.
      expect(screen.queryByLabelText(/sla target/i)).not.toBeInTheDocument()
    },
  )

  it('opens /admin/settings/users/ (with a closing slash) in the Settings layout', async () => {
    renderWithProviders(<App />, { route: '/admin/settings/users/' })

    expect(await screen.findByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
  })

  it('takes the access away at once when the server says the signed-in role has changed', async () => {
    const user = userEvent.setup()
    const priya = {
      id: 'p1',
      email: 'priya@zlk.com',
      name: 'Priya',
      role: 'agent',
      suggested_role: null,
      status: 'active',
      is_me: false,
    }
    const routes = {
      ...signedInAs('admin'),
      'GET /admin/users': { body: { items: [priya], total: 1, page: 1, page_size: 200 } },
      'GET /admin/invites': EMPTY_PAGE,
      'PATCH /admin/users/p1': apiError(403, 'permission_denied', 'Your role doesn’t allow this action.'),
    }
    mockApi(routes)
    renderWithProviders(<App />, { route: '/admin/settings/users' })
    await screen.findByText('priya@zlk.com')

    // Meanwhile another admin has made this user an Agent. Their next change is refused (403) ...
    Object.assign(routes, { 'GET /me': meFor('agent') })
    await user.click(screen.getByRole('button', { name: 'Disable' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disable' }))

    // ... and the page and menu follow the new role without a reload.
    expect(await screen.findByRole('heading', { level: 1, name: 'Agent home' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'Users' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Settings/ })).not.toBeInTheDocument()
  })

  it('moves between the new pages and stays in the Settings layout', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/admin/settings/users' })
    await screen.findByRole('heading', { level: 1, name: 'Users' })

    await user.click(within(screen.getByTestId('nav-subs')).getByRole('link', { name: 'SLA & hours' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'LK Ticket Hub' })).not.toBeInTheDocument()
  })
})

/** A test-only Back button. It does what the browser's Back button does. */
function BackButton() {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(-1)}>
      test back
    </button>
  )
}

describe('moving between System status and Settings', () => {
  const systemStatusHeading = () => screen.findByRole('heading', { level: 2, name: 'System status' })
  const usersHeading = () => screen.findByRole('heading', { level: 1, name: 'Users' })

  it('goes from Settings back to System status with the "← System status" link, and returns', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/admin/settings/roles' })

    await user.click(await screen.findByRole('link', { name: '← System status' }))
    expect(await systemStatusHeading()).toBeInTheDocument()
    expect(previewStrip()).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Settings' }))
    expect(await usersHeading()).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
  })

  it('shows the link on a deeper Settings page too', async () => {
    renderWithProviders(<App />, { route: '/admin/settings/sla-hours' })
    expect(await screen.findByRole('link', { name: '← System status' })).toHaveAttribute(
      'href',
      '/system-status',
    )
  })

  it('does not show the link on the System status page', () => {
    renderWithProviders(<App />, { route: '/system-status' })

    expect(screen.queryByRole('link', { name: '← System status' })).not.toBeInTheDocument()
  })

  it('goes back to System status with the browser Back button after entering Settings', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <BackButton />
        <App />
      </>,
      { route: '/system-status' },
    )

    await user.click(screen.getByRole('link', { name: 'Settings' }))
    expect(await usersHeading()).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'test back' }))
    expect(await systemStatusHeading()).toBeInTheDocument()
  })

  it('does not leave an extra history entry when /admin/settings redirects to Users', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <BackButton />
        <Link to="/admin/settings">go to the old Settings address</Link>
        <App />
      </>,
      { route: '/system-status' },
    )

    await user.click(screen.getByRole('link', { name: 'go to the old Settings address' }))
    expect(await usersHeading()).toBeInTheDocument()

    // If the redirect had added its own history entry, Back would land on /admin/settings again,
    // which redirects to Users once more. Here Back goes straight to System status.
    await user.click(screen.getByRole('button', { name: 'test back' }))
    expect(await systemStatusHeading()).toBeInTheDocument()
  })

  it('opens the Users page at / (the root address)', async () => {
    renderWithProviders(<App />, { route: '/' })

    expect(await usersHeading()).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
    const subs = within(screen.getByTestId('nav-subs'))
    expect(subs.getByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('heading', { level: 2, name: 'System status' })).not.toBeInTheDocument()
  })

  it('does not leave an extra history entry when / redirects to Users', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <>
        <BackButton />
        <Link to="/">go to the root address</Link>
        <App />
      </>,
      { route: '/system-status' },
    )
    expect(await systemStatusHeading()).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'go to the root address' }))
    expect(await usersHeading()).toBeInTheDocument()

    // If the redirect had added its own history entry, Back would land on / again, which redirects to
    // Users once more. Here Back goes straight to System status.
    await user.click(screen.getByRole('button', { name: 'test back' }))
    expect(await systemStatusHeading()).toBeInTheDocument()
  })
})
