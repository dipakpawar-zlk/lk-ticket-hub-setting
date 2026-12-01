/**
 * Small wrapper around fetch for calling our backend (/api/v1/...).
 *
 * - Sends the session cookie (same origin) and the CSRF header the API expects (ADR-0002).
 * - Turns error responses into an ApiError with the backend's plain-language message.
 *
 * In Stage 4 this is joined by types generated from the backend's OpenAPI spec.
 */

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  /** The backend's `details` object, for example `{ field: 'email' }` or `{ fields: [...] }`. */
  readonly details: Record<string, unknown>

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

type ErrorBody = { error?: { code?: string; message?: string; details?: Record<string, unknown> } }

export async function apiRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  headers.set('X-Requested-With', 'lk-ticket-hub')

  try {
    return await fetch(`/api/v1${path}`, { ...init, headers, credentials: 'same-origin' })
  } catch {
    throw new ApiError(0, 'network_error', 'Can’t reach the server. Check that the backend is running.')
  }
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ErrorBody
    throw new ApiError(
      response.status,
      body.error?.code ?? 'http_error',
      body.error?.message ?? `The server answered with an error (${response.status}).`,
      body.error?.details ?? {},
    )
  }
  return (await response.json()) as T
}

export async function apiGet<T>(path: string): Promise<T> {
  return readJson<T>(await apiRequest(path))
}

/** POST, PUT, PATCH or DELETE with an optional JSON body. */
export async function apiSend<T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const init: RequestInit = { method }
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body)
  }
  return readJson<T>(await apiRequest(path, init))
}
