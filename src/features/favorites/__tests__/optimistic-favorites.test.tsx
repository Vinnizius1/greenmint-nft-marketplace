// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { bootstrapAuthSession, performLogin } from '@/features/auth/auth-service'
import { sessionStore } from '@/features/auth/session-store'
import { handlers } from '@/mocks/handlers'
import { clearActiveSocketClients } from '@/mocks/ws-hub'
import { httpClient, setGuestSessionId } from '@/shared/api/http-client'
import { createAppQueryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { realtimeSocket } from '@/shared/api/socket-client'
import type { CatalogResponse } from '@/shared/contracts'
import {
  useFavoritesQuery,
  useToggleFavoriteMutation,
  type FavoritesResponse,
} from '../use-favorites'

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ href: '/' }),
}))

const BASE = 'http://localhost:3000'
const server = setupServer(...handlers)

describe('Fatia 3 — Optimistic Favorites with Rollback on Server Error', () => {
  beforeAll(() => {
    httpClient.defaults.baseURL = `${BASE}/api/v1`
    server.listen({ onUnhandledRequest: 'error' })
  })

  beforeEach(async () => {
    window.localStorage.clear()
    sessionStore.clearSession()
    setGuestSessionId('vitest-guest-fav')
    await httpClient.post(`${BASE}/__mock/reset`)
  })

  afterEach(() => {
    realtimeSocket.disconnect()
    clearActiveSocketClients()
  })

  afterAll(() => {
    server.close()
  })

  it('optimistically adds a favorite immediately and rolls back cleanly when API returns 500', async () => {
    const queryClient = createAppQueryClient()
    await bootstrapAuthSession(queryClient)
    const session = await performLogin(
      { email: 'alex@kurio.art', password: 'Kurio@2026' },
      queryClient,
    )

    const catalogRes = await httpClient.get<CatalogResponse>('/nfts')
    const targetNft = catalogRes.data.items.find((n) => n.id === 'nft-02')
    expect(targetNft).toBeDefined()

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(
      () => ({
        favorites: useFavoritesQuery(),
        toggle: useToggleFavoriteMutation(),
      }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.favorites.isSuccess).toBe(true))
    const initialIds = result.current.favorites.data?.favoriteIds ?? []
    expect(initialIds).not.toContain('nft-02')

    // 1. Slow down + fail next HTTP request with 500 so we observe both optimistic state and rollback
    await httpClient.post(`${BASE}/__mock/scenario`, {
      latencyMs: 120,
      forceNextErrorStatus: 500,
    })

    act(() => {
      result.current.toggle.mutate({ nft: targetNft!, nextIsFavorite: true })
    })

    // 2. Optimistic cache update must appear BEFORE the failed response resolves
    await waitFor(() => {
      const cached = queryClient.getQueryData<FavoritesResponse>(
        queryKeys.favorites.byUser(session.user.id),
      )
      expect(cached?.favoriteIds).toContain('nft-02')
    })

    // 3. After 500 error settles, rollback must restore original favoriteIds without nft-02
    await waitFor(() => {
      expect(result.current.toggle.isError).toBe(true)
    })

    await waitFor(() => {
      const restored = queryClient.getQueryData<FavoritesResponse>(
        queryKeys.favorites.byUser(session.user.id),
      )
      expect(restored?.favoriteIds).toEqual(initialIds)
    })
  })
})
