import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from './App'
import { renderWithProviders } from './test/render'

beforeEach(() => {
  // The Settings layout scrolls to the top on a page change, and jsdom does not implement scrolling.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  // System status calls the backend, which does not exist in a test.
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
})

const previewStrip = () => screen.queryByText(/Preview for approval/)

describe('the current layout (unchanged)', () => {
  it('shows System status at /', async () => {
    renderWithProviders(<App />, { route: '/' })

    expect(screen.getByRole('heading', { level: 1, name: 'LK Ticket Hub' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'System status' })).toBeInTheDocument()
    expect(await screen.findByText('Unreachable')).toBeInTheDocument()
    expect(previewStrip()).not.toBeInTheDocument()
  })

  it('shows the old Settings page at /admin/settings', async () => {
    renderWithProviders(<App />, { route: '/admin/settings' })

    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toBeInTheDocument()
    expect(await screen.findByLabelText(/sla target/i)).toBeInTheDocument()
    expect(previewStrip()).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument()
  })

  it('keeps the two sidebar links working', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/' })

    await user.click(screen.getByRole('link', { name: 'Settings' }))
    expect(await screen.findByLabelText(/sla target/i)).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'System status' }))
    expect(screen.getByRole('heading', { level: 2, name: 'System status' })).toBeInTheDocument()
  })

  it('shows "Page not found" for an unknown address', () => {
    renderWithProviders(<App />, { route: '/nothing-here' })

    expect(screen.getByRole('heading', { level: 2, name: 'Page not found' })).toBeInTheDocument()
    expect(previewStrip()).not.toBeInTheDocument()
  })

  it('treats /admin/settings/ (with a closing slash) as the old Settings page', async () => {
    renderWithProviders(<App />, { route: '/admin/settings/' })

    expect(await screen.findByLabelText(/sla target/i)).toBeInTheDocument()
    expect(previewStrip()).not.toBeInTheDocument()
  })
})

describe('the Settings layout', () => {
  it.each([
    ['/admin/settings/users', 'Users'],
    ['/admin/settings/roles', 'Roles & permissions'],
    ['/admin/settings/request-types', 'Request types'],
    ['/admin/settings/request-types/edit', 'Request type: Name change'],
    ['/admin/settings/sla-hours', 'SLA & hours'],
  ])('shows %s in the Settings layout', (route, title) => {
    renderWithProviders(<App />, { route })

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    // The current layout's header is not there.
    expect(screen.queryByRole('heading', { level: 1, name: 'LK Ticket Hub' })).not.toBeInTheDocument()
  })

  it.each(['/admin/settings/foo', '/admin/settings/users/extra', '/admin/settings/request-types/nope'])(
    'sends the unknown address %s to Users',
    async (route) => {
      renderWithProviders(<App />, { route })

      expect(await screen.findByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
      const subs = within(screen.getByTestId('nav-subs'))
      expect(subs.getByRole('link', { name: 'Users' })).toHaveAttribute('aria-current', 'page')
    },
  )

  it('opens /admin/settings/users/ (with a closing slash) in the Settings layout', () => {
    renderWithProviders(<App />, { route: '/admin/settings/users/' })

    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
  })

  it('moves between the new pages and stays in the Settings layout', async () => {
    const user = userEvent.setup()
    renderWithProviders(<App />, { route: '/admin/settings/users' })

    await user.click(within(screen.getByTestId('nav-subs')).getByRole('link', { name: 'SLA & hours' }))

    expect(screen.getByRole('heading', { level: 1, name: 'SLA & hours' })).toBeInTheDocument()
    expect(previewStrip()).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: 'LK Ticket Hub' })).not.toBeInTheDocument()
  })
})
