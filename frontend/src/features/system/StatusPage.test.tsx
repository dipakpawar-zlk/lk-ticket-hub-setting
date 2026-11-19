import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderWithProviders } from '../../test/render'
import { StatusPage } from './StatusPage'

function mockFetchJson(status: number, body: unknown) {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  )
}

describe('StatusPage', () => {
  it('shows backend and database OK when the health check passes', async () => {
    mockFetchJson(200, { status: 'ok', database: 'ok', app_env: 'development', zoho_mode: 'fake' })

    renderWithProviders(<StatusPage />)

    expect(await screen.findByText('Zoho: fake')).toBeInTheDocument()
    expect(screen.getAllByText('OK')).toHaveLength(2)
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/v1/health', expect.anything())
  })

  it('shows the database as unavailable when the API reports it (503)', async () => {
    mockFetchJson(503, {
      status: 'degraded',
      database: 'unavailable',
      app_env: 'development',
      zoho_mode: 'fake',
    })

    renderWithProviders(<StatusPage />)

    expect(await screen.findByText('Unavailable')).toBeInTheDocument()
    expect(screen.getByText('OK')).toBeInTheDocument() // the backend itself answered
  })

  it('shows the backend as unreachable when the request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))

    renderWithProviders(<StatusPage />)

    expect(await screen.findByText('Unreachable')).toBeInTheDocument()
  })
})
