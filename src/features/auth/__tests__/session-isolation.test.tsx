// @vitest-environment jsdom
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { handlers } from '@/mocks/handlers'
import { clearActiveSocketClients } from '@/mocks/ws-hub'
import { httpClient, setGuestSessionId } from '@/shared/api/http-client'
import { createAppQueryClient } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { realtimeSocket } from '@/shared/api/socket-client'
import type { Wallet } from '@/shared/contracts'
import {
  bootstrapAuthSession,
  performLogin,
  performLogout,
  registerSessionExpiredNavigator,
} from '../auth-service'
import { sessionStore } from '../session-store'

const BASE = 'http://localhost:3000'
const server = setupServer(...handlers)

describe('Fatia 2 — Auth Session Isolation & 401 Expiry Recovery', () => {
  beforeAll(() => {
    httpClient.defaults.baseURL = `${BASE}/api/v1`
    server.listen({ onUnhandledRequest: 'error' })
  })

  beforeEach(async () => {
    window.localStorage.clear()
    sessionStore.clearSession()
    setGuestSessionId('vitest-guest-auth')
    await httpClient.post(`${BASE}/__mock/reset`)
  })

  afterEach(() => {
    realtimeSocket.disconnect()
    clearActiveSocketClients()
  })

  afterAll(() => {
    server.close()
  })

  it('purges private TanStack Query caches on logout and isolates Alex vs Maya sessions', async () => {
    const queryClient = createAppQueryClient()
    await bootstrapAuthSession(queryClient)

    // 1. Login as Alex Rivera
    const alexSession = await performLogin(
      { email: 'alex@kurio.art', password: 'Kurio@2026' },
      queryClient,
    )
    expect(alexSession.user.id).toBe('user-alex')

    const alexFavRes = await httpClient.get<{ favoriteIds: string[] }>('/favorites')
    queryClient.setQueryData(queryKeys.favorites.byUser('user-alex'), alexFavRes.data)

    const alexWalletsRes = await httpClient.get<{ wallets: Wallet[] }>('/wallets')
    queryClient.setQueryData(queryKeys.wallets.byUser('user-alex'), alexWalletsRes.data.wallets)
    expect(alexWalletsRes.data.wallets).toHaveLength(2)

    // 2. Logout must purge all private cached queries and clear sessionStore
    await performLogout(queryClient)
    expect(sessionStore.getSnapshot()).toBeNull()
    expect(queryClient.getQueryData(queryKeys.favorites.byUser('user-alex'))).toBeUndefined()
    expect(queryClient.getQueryData(queryKeys.wallets.byUser('user-alex'))).toBeUndefined()

    // 3. Login as Maya Lin — must never read Alex's cached data
    const mayaSession = await performLogin(
      { email: 'maya@kurio.art', password: 'Kurio@2026' },
      queryClient,
    )
    expect(mayaSession.user.id).toBe('user-maya')

    const mayaWalletsRes = await httpClient.get<{ wallets: Wallet[] }>('/wallets')
    queryClient.setQueryData(queryKeys.wallets.byUser('user-maya'), mayaWalletsRes.data.wallets)
    expect(mayaWalletsRes.data.wallets).toHaveLength(1)
    expect(mayaWalletsRes.data.wallets[0]?.userId).toBe('user-maya')
    expect(queryClient.getQueryData(queryKeys.favorites.byUser('user-alex'))).toBeUndefined()
  })

  it('recovers cleanly from 401 session expiration, clearing private cache and redirecting with target path', async () => {
    const queryClient = createAppQueryClient()
    const expiredRedirectSpy = vi.fn()
    registerSessionExpiredNavigator(expiredRedirectSpy)

    await bootstrapAuthSession(queryClient)
    await performLogin({ email: 'alex@kurio.art', password: 'Kurio@2026' }, queryClient)
    queryClient.setQueryData(queryKeys.profile.byUser('user-alex'), { id: 'user-alex' })

    // Arm forced 401 expiration on next authenticated MSW request
    await httpClient.post(`${BASE}/__mock/scenario`, { expireNextAuthRequest: true })

    await expect(httpClient.get('/profile')).rejects.toThrow()

    expect(sessionStore.getSnapshot()).toBeNull()
    expect(queryClient.getQueryData(queryKeys.profile.byUser('user-alex'))).toBeUndefined()
    expect(expiredRedirectSpy).toHaveBeenCalledTimes(1)
  })
})
