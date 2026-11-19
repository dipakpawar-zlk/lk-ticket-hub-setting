import { apiRequest } from '../../api/client'

/** Shape of GET /api/v1/health (backend/app/api/v1/health.py). */
export type Health = {
  status: 'ok' | 'degraded'
  database: 'ok' | 'unavailable'
  app_env: string
  zoho_mode: string
}

/**
 * The health endpoint answers 503 *with a body* when the database is down,
 * so we read the body for both 200 and 503 instead of treating 503 as a failure.
 */
export async function fetchHealth(): Promise<Health> {
  const response = await apiRequest('/health')
  if (response.status === 200 || response.status === 503) {
    return (await response.json()) as Health
  }
  throw new Error(`Unexpected response from the health check (${response.status}).`)
}
