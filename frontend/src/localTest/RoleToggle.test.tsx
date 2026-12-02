import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { meFor, mockApi } from '../test/mockApi'
import { RoleToggle } from './RoleToggle'

afterEach(() => {
  document.getElementById('root')?.remove()
})

function setup(role: 'admin' | 'team_lead' | 'agent') {
  const root = document.createElement('div')
  root.id = 'root'
  document.body.appendChild(root)
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign })
  const api = mockApi({ 'GET /me': meFor(role) })
  const original = globalThis.fetch
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes('__local_test__') ? new Response('{}', { status: 200 }) : original(input, init),
    ),
  )
  render(<RoleToggle />)
  return { assign, api, root }
}

describe('the local role toggle', () => {
  it('shows Admin, Team Leader and Agent, with the current role selected', async () => {
    setup('team_lead')

    expect(screen.getByRole('button', { name: 'Admin' })).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Team Leader' })).toHaveAttribute('aria-pressed', 'true'),
    )
    expect(screen.getByRole('button', { name: 'Agent' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/LOCAL TEST ONLY/)).toBeInTheDocument()
  })

  it.each([
    ['Admin', 'admin', '/admin/settings/users'],
    ['Team Leader', 'team_lead', '/team_leader/settings/'],
    ['Agent', 'agent', '/agent'],
  ])(
    'choosing %s switches the role, hides the old screen at once and goes to %s',
    async (label, key, home) => {
      const user = userEvent.setup()
      const { assign, root } = setup('admin')

      await user.click(screen.getByRole('button', { name: label }))

      expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true')
      await waitFor(() => expect(assign).toHaveBeenCalledWith(home))
      const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find((c) =>
        String(c[0]).includes('__local_test__'),
      )
      expect(String(call?.[0])).toBe(`http://localhost:8000/__local_test__/role?role=${key}`)
      expect(call?.[1]).toMatchObject({ credentials: 'include' })
      expect(root.style.visibility).toBe('hidden')
    },
  )

  it('shows the screen again and says so when the local test backend is not running', async () => {
    const user = userEvent.setup()
    const { assign, root } = setup('admin')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    )

    await user.click(screen.getByRole('button', { name: 'Agent' }))

    expect(await screen.findByText(/Local test backend not reachable/)).toBeInTheDocument()
    expect(assign).not.toHaveBeenCalled()
    expect(root.style.visibility).toBe('visible')
  })
})
