import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'

import { ApiError } from './client'

/** A 401 or 403 won't fix itself by retrying. Anything else gets one more try. */
function retryOnce(failures: number, error: Error): boolean {
  if (error instanceof ApiError && [401, 403].includes(error.status)) return false
  return failures < 1
}

/**
 * Makes the app's query client. When the server answers 403 (for example an admin was just made an
 * agent), it reloads "who am I" (GET /me), so the menu and the page match the new role straight away.
 */
export function createQueryClient(config?: ConstructorParameters<typeof QueryClient>[0]) {
  const refreshMeOnForbidden = (error: Error) => {
    if (error instanceof ApiError && error.status === 403) {
      void client.invalidateQueries({ queryKey: ['me'] })
    }
  }
  const client: QueryClient = new QueryClient({
    defaultOptions: { queries: { retry: retryOnce }, ...config?.defaultOptions },
    queryCache: new QueryCache({ onError: refreshMeOnForbidden }),
    mutationCache: new MutationCache({ onError: refreshMeOnForbidden }),
  })
  return client
}
