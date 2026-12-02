import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  configureHttpAuthHooks,
  httpClient,
  setGuestSessionId,
} from '@/shared/api/http-client'
import { clearPrivateSessionCache, createAppQueryClient } from '@/shared/api/query-client'
import { realtimeSocket } from '@/shared/api/socket-client'
import type {
  CartQuote,
  CartResponse,
  CatalogResponse,
  NftDetailResponse,
  OrderReceipt,
  SessionResponse,
} from '@/shared/contracts'
import { handlers } from '../handlers'
import { clearActiveSocketClients } from '../ws-hub'

const BASE = 'http://localhost:3000'
const server = setupServer(...handlers)

describe('Fatia 1 — Full MSW REST + Idempotency + Session Isolation + Socket.IO Reconciliation', () => {
  let activeToken: string | null = null

  beforeAll(() => {
    server.listen({ onUnhandledRequest: 'error' })
  })

  beforeEach(async () => {
    activeToken = null
    setGuestSessionId('vitest-guest-1')
    configureHttpAuthHooks({
      getToken: () => activeToken,
      onUnauthorized: () => {
        activeToken = null
      },
    })
    await httpClient.post(`${BASE}/__mock/reset`)
  })

  afterEach(() => {
    realtimeSocket.disconnect()
    clearActiveSocketClients()
    server.resetHandlers()
  })

  afterAll(() => {
    server.close()
  })

  it('supports combinable catalog filters, sorting, 4-page pagination, and 404 detail handling', async () => {
    const page1 = await httpClient.get<CatalogResponse>(`${BASE}/api/v1/nfts?page=1`)
    expect(page1.data.total).toBe(36)
    expect(page1.data.totalPages).toBe(4)
    expect(page1.data.items).toHaveLength(9)

    const filtered = await httpClient.get<CatalogResponse>(
      `${BASE}/api/v1/nfts?categories=digital-art&networks=ethereum&sort=price_asc`,
    )
    expect(filtered.data.items.length).toBeGreaterThan(0)
    expect(filtered.data.items.every((n) => n.category === 'digital-art' && n.network === 'ethereum')).toBe(
      true,
    )

    const missing = await httpClient
      .get(`${BASE}/api/v1/nfts/does-not-exist`)
      .catch((err: unknown) => err)
    expect((missing as { response?: { status: number } }).response?.status).toBe(404)
  })

  it('isolates favorites & wallets across users and handles session expiration (401)', async () => {
    const queryClient = createAppQueryClient()

    const alexLogin = await httpClient.post<SessionResponse>(`${BASE}/api/v1/auth/login`, {
      email: 'alex@kurio.art',
      password: 'Kurio@2026',
    })
    activeToken = alexLogin.data.accessToken
    queryClient.setQueryData(['favorites', alexLogin.data.user.id], ['nft-01'])

    const alexFavs = await httpClient.get<{ favoriteIds: string[] }>(`${BASE}/api/v1/favorites`)
    expect(alexFavs.data.favoriteIds).toEqual(['nft-01', 'nft-03'])

    // Trigger deterministic session expiration on next authenticated call
    await httpClient.post(`${BASE}/__mock/scenario`, { expireNextAuthRequest: true })
    const expiredAttempt = await httpClient
      .get(`${BASE}/api/v1/profile`)
      .catch((err: unknown) => err)
    expect((expiredAttempt as { response?: { status: number } }).response?.status).toBe(401)
    expect(activeToken).toBeNull()

    // Switch to Maya and ensure Alex's private cache is purged
    clearPrivateSessionCache(queryClient)
    expect(queryClient.getQueryData(['favorites', alexLogin.data.user.id])).toBeUndefined()

    const mayaLogin = await httpClient.post<SessionResponse>(`${BASE}/api/v1/auth/login`, {
      email: 'maya@kurio.art',
      password: 'Kurio@2026',
    })
    activeToken = mayaLogin.data.accessToken

    const mayaFavs = await httpClient.get<{ favoriteIds: string[] }>(`${BASE}/api/v1/favorites`)
    expect(mayaFavs.data.favoriteIds).toEqual(['nft-16'])
  })

  it('merges guest cart on login, validates coupons in BigInt ETH, and enforces checkout idempotency + live quote guard', async () => {
    // 1. Add item as guest
    await httpClient.put<CartResponse>(`${BASE}/api/v1/cart/items`, {
      nftId: 'nft-01',
      editionId: 'nft-01-ed-1of50',
      quantity: 2,
      mode: 'set',
    })

    // 2. Login as Alex and merge guest cart
    const login = await httpClient.post<SessionResponse>(`${BASE}/api/v1/auth/login`, {
      email: 'alex@kurio.art',
      password: 'Kurio@2026',
    })
    activeToken = login.data.accessToken

    const merged = await httpClient.post<CartResponse>(`${BASE}/api/v1/cart/merge`, {})
    expect(merged.data.ownerKey).toBe('user-alex')
    expect(merged.data.items).toHaveLength(1)
    expect(merged.data.items[0]?.quantity).toBe(2)

    // 3. Reject expired coupon & calculate valid coupon accurately (2 * 1.19 = 2.38, -10% = 2.142, +0.016 = 2.158)
    const expiredQuote = await httpClient
      .post(`${BASE}/api/v1/cart/quote`, { couponCode: 'EXPIRED50', network: 'ethereum' })
      .catch((err: unknown) => err)
    expect((expiredQuote as { response?: { status: number } }).response?.status).toBe(422)

    const quoteRes = await httpClient.post<CartQuote>(`${BASE}/api/v1/cart/quote`, {
      couponCode: 'KURIO10',
      network: 'ethereum',
    })
    expect(quoteRes.data.subtotalEth).toBe('2.38')
    expect(quoteRes.data.discountEth).toBe('0.238')
    expect(quoteRes.data.totalEth).toBe('2.158')

    // 4. Live price mutation makes old quoteHash stale -> 409 QUOTE_STALE
    await httpClient.post(`${BASE}/__mock/mutate-nft`, {
      nftId: 'nft-01',
      editionId: 'nft-01-ed-1of50',
      priceEth: '1.50',
    })

    const staleAttempt = await httpClient
      .post(
        `${BASE}/api/v1/orders`,
        {
          quoteId: quoteRes.data.quoteId,
          quoteHash: quoteRes.data.quoteHash,
          expectedTotalEth: quoteRes.data.totalEth,
          walletId: 'wallet-alex-1',
          network: 'ethereum',
          walletSimulation: 'approve',
          collectorDisplayName: login.data.user.displayName,
          collectorUsername: login.data.user.username,
          collectorEmail: login.data.user.email,
          couponCode: 'KURIO10',
          purchasedItems: [{ nftId: 'nft-01', editionId: 'nft-01-ed-1of50', quantity: 2 }],
        },
        { headers: { 'Idempotency-Key': 'idem-key-1' } },
      )
      .catch((err: unknown) => err)
    expect((staleAttempt as { response?: { status: number } }).response?.status).toBe(409)

    // 5. Fetch fresh quote and place order idempotently
    const freshQuote = await httpClient.post<CartQuote>(`${BASE}/api/v1/cart/quote`, {
      couponCode: 'KURIO10',
      network: 'ethereum',
    })
    expect(freshQuote.data.totalEth).toBe('2.716') // 3.00 - 0.30 + 0.016

    const orderPayload = {
      quoteId: freshQuote.data.quoteId,
      quoteHash: freshQuote.data.quoteHash,
      expectedTotalEth: freshQuote.data.totalEth,
      walletId: 'wallet-alex-1',
      network: 'ethereum' as const,
      walletSimulation: 'approve' as const,
      collectorDisplayName: login.data.user.displayName,
      collectorUsername: login.data.user.username,
      collectorEmail: login.data.user.email,
      couponCode: 'KURIO10',
      purchasedItems: [{ nftId: 'nft-01', editionId: 'nft-01-ed-1of50', quantity: 2 }],
    }

    const firstOrder = await httpClient.post<OrderReceipt>(`${BASE}/api/v1/orders`, orderPayload, {
      headers: { 'Idempotency-Key': 'idem-key-2' },
    })
    expect(firstOrder.status).toBe(201)
    expect(firstOrder.data.status).toBe('confirmed')

    // Replaying same Idempotency-Key returns same order without double charge
    const replayOrder = await httpClient.post<OrderReceipt>(`${BASE}/api/v1/orders`, orderPayload, {
      headers: { 'Idempotency-Key': 'idem-key-2' },
    })
    expect(replayOrder.status).toBe(200)
    expect(replayOrder.data.id).toBe(firstOrder.data.id)

    // Reusing key with different payload returns 409 IDEMPOTENCY_CONFLICT
    const conflictReplay = await httpClient
      .post(
        `${BASE}/api/v1/orders`,
        {
          ...orderPayload,
          purchasedItems: [{ nftId: 'nft-01', editionId: 'nft-01-ed-1of50', quantity: 1 }],
        },
        { headers: { 'Idempotency-Key': 'idem-key-2' } },
      )
      .catch((err: unknown) => err)
    expect((conflictReplay as { response?: { status: number } }).response?.status).toBe(409)
  })

  it('delivers live nft.updated over Socket.IO, deduplicates/rejects stale versions, and isolates order events per user', async () => {
    const queryClient = createAppQueryClient()
    const login = await httpClient.post<SessionResponse>(`${BASE}/api/v1/auth/login`, {
      email: 'alex@kurio.art',
      password: 'Kurio@2026',
    })
    activeToken = login.data.accessToken

    const detailRes = await httpClient.get<NftDetailResponse>(`${BASE}/api/v1/nfts/nft-01`)
    queryClient.setQueryData(['nft-detail', 'nft-01'], detailRes.data)
    realtimeSocket.seedKnownEntityVersion('nft:nft-01', detailRes.data.nft.version)

    realtimeSocket.syncSession({
      userId: login.data.user.id,
      token: activeToken,
      queryClient,
      baseUrl: BASE,
    })

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 4000)
      const unsubscribe = realtimeSocket.onStatusChange((status) => {
        if (status === 'connected') {
          clearTimeout(timer)
          unsubscribe()
          resolve()
        }
      })
    })

    const receivedEventPromise = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('nft.updated timeout')), 4000)
      const unsubscribe = realtimeSocket.onNftUpdated((evt) => {
        clearTimeout(timer)
        unsubscribe()
        resolve(evt.payload.primaryPriceEth)
      })
    })

    await httpClient.post(`${BASE}/__mock/mutate-nft`, {
      nftId: 'nft-01',
      editionId: 'nft-01-ed-1of50',
      priceEth: '2.55',
    })

    const updatedPrice = await receivedEventPromise
    expect(updatedPrice).toBe('2.55')

    const cachedDetail = queryClient.getQueryData<NftDetailResponse>(['nft-detail', 'nft-01'])
    expect(cachedDetail?.nft.primaryPriceEth).toBe('2.55')
    expect(cachedDetail?.nft.version).toBe(2)

    // Stale event with older version <= 2 MUST be ignored
    const acceptedStale = realtimeSocket.processIncomingNftEvent({
      eventType: 'nft.updated',
      eventId: 'evt-stale-999',
      entityId: 'nft-01',
      version: 1,
      occurredAt: new Date().toISOString(),
      payload: {
        nftId: 'nft-01',
        primaryPriceEth: '0.10',
        editions: detailRes.data.nft.editions,
        updatedAt: new Date().toISOString(),
      },
    })
    expect(acceptedStale).toBe(false)
    expect(queryClient.getQueryData<NftDetailResponse>(['nft-detail', 'nft-01'])?.nft.primaryPriceEth).toBe(
      '2.55',
    )

    // Order event belonging to another user (user-maya) MUST be rejected
    const acceptedForeignOrder = realtimeSocket.processIncomingOrderEvent({
      eventType: 'order.updated',
      eventId: 'evt-foreign-order',
      entityId: 'ord-999',
      targetUserId: 'user-maya',
      version: 2,
      occurredAt: new Date().toISOString(),
      payload: {
        orderId: 'ord-999',
        status: 'confirmed',
        txHash: '0x1234...ABCD',
        explorerUrl: 'https://etherscan.io/tx/0x1234',
        failureReason: null,
        updatedAt: new Date().toISOString(),
      },
    })
    expect(acceptedForeignOrder).toBe(false)
  })
})
