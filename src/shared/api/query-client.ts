import { QueryClient } from '@tanstack/react-query'
import axios from 'axios'

const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403, 404, 409, 422])

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) {
    return false
  }
  if (axios.isCancel(error)) {
    return false
  }
  if (axios.isAxiosError(error)) {
    const status = error.response?.status
    if (status && NON_RETRYABLE_STATUS_CODES.has(status)) {
      return false
    }
  }
  return true
}

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: shouldRetryQuery,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  })
}

export const PRIVATE_QUERY_ROOTS = [
  'favorites',
  'orders',
  'profile',
  'wallets',
  'session',
  'cart-quote',
] as const

/**
 * Purges user-scoped cached data on logout or account switch so no private state leaks.
 */
export function clearPrivateSessionCache(queryClient: QueryClient): void {
  for (const root of PRIVATE_QUERY_ROOTS) {
    queryClient.removeQueries({ queryKey: [root] })
  }
  queryClient.removeQueries({
    predicate: (query) => query.queryKey[0] === 'cart' && query.queryKey[1] !== 'guest',
  })
}
