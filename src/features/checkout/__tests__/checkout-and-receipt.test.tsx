// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { bootstrapAuthSession, performLogin } from '@/features/auth/auth-service'
import { sessionStore } from '@/features/auth/session-store'
import { cartPreferencesStore } from '@/features/cart/cart-preferences-store'
import { useCartQuery } from '@/features/cart/use-cart'
import {
  buildOrderFingerprint,
  clearAllCheckoutStorageForUser,
  getOrCreateIdempotencyKey,
} from '@/features/checkout/checkout-storage'
import { useCreateOrderMutation, useOrderDetailQuery } from '@/features/checkout/use-orders'
import { handlers } from '@/mocks/handlers'
import { clearActiveSocketClients } from '@/mocks/ws-hub'
import { httpClient, setGuestSessionId } from '@/shared/api/http-client'
import { createAppQueryClient } from '@/shared/api/query-client'
import { realtimeSocket } from '@/shared/api/socket-client'
import {
  parseApiError,
  type CartQuote,
  type CatalogResponse,
  type OrderReceipt,
} from '@/shared/contracts'

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ href: '/checkout' }),
}))

const BASE = 'http://localhost:3000'
const server = setupServer(...handlers)

describe('Fatia 6 — Idempotent Checkout, Live Quote Guard, Pending Settlement & Immutable Receipt', () => {
  beforeAll(() => {
    httpClient.defaults.baseURL = `${BASE}/api/v1`
    server.listen({ onUnhandledRequest: 'error' })
  })

  beforeEach(async () => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    sessionStore.clearSession()
    cartPreferencesStore.clear()
    setGuestSessionId('vitest-guest-checkout')
    await httpClient.post(`${BASE}/__mock/reset`)
  })

  afterEach(() => {
    realtimeSocket.disconnect()
    clearActiveSocketClients()
  })

  afterAll(() => {
    server.close()
  })

  it('completes purchase, deducts only purchased items, and keeps receipt immutable after later nft.updated', async () => {
    const queryClient = createAppQueryClient()
    await bootstrapAuthSession(queryClient)
    const session = await performLogin(
      { email: 'alex@kurio.art', password: 'Kurio@2026' },
      queryClient,
    )

    const catalog = await httpClient.get<CatalogResponse>('/nfts')
    const ape = catalog.data.items.find((n) => n.id === 'nft-01')!
    const ed50 = ape.editions.find((e) => e.label === '1/50')!

    await httpClient.put('/cart/items', {
      nftId: ape.id,
      editionId: ed50.id,
      quantity: 2,
      mode: 'set',
    })

    const quoteRes = await httpClient.post<CartQuote>('/cart/quote', {
      network: 'ethereum',
      couponCode: 'KURIO10',
    })

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(
      () => ({
        cart: useCartQuery(),
        createOrder: useCreateOrderMutation(),
      }),
      { wrapper },
    )

    const idempotencyKey = getOrCreateIdempotencyKey(
      session.user.id,
      buildOrderFingerprint({
        userId: session.user.id,
        walletId: 'wallet-alex-1',
        network: 'ethereum',
        couponCode: 'KURIO10',
        purchasedItems: [{ nftId: ape.id, editionId: ed50.id, quantity: 2 }],
      }),
    )

    let createdOrder: OrderReceipt | undefined
    await act(async () => {
      createdOrder = await result.current.createOrder.mutateAsync({
        idempotencyKey,
        payload: {
          quoteId: quoteRes.data.quoteId,
          quoteHash: quoteRes.data.quoteHash,
          expectedTotalEth: quoteRes.data.totalEth,
          walletId: 'wallet-alex-1',
          network: 'ethereum',
          walletSimulation: 'approve',
          collectorDisplayName: session.user.displayName,
          collectorUsername: session.user.username,
          collectorEmail: session.user.email,
          couponCode: 'KURIO10',
          purchasedItems: [{ nftId: ape.id, editionId: ed50.id, quantity: 2 }],
        },
      })
    })

    expect(createdOrder?.status).toBe('confirmed')
    expect(createdOrder?.totalEth).toBe('2.158')

    // Cart should be cleared after confirmation
    await waitFor(() => expect(result.current.cart.data?.items).toHaveLength(0))

    // Later catalog price change MUST NOT mutate the confirmed order receipt snapshot
    await httpClient.post(`${BASE}/__mock/mutate-nft`, {
      nftId: ape.id,
      editionId: ed50.id,
      priceEth: '9.99',
    })

    const fetchedReceipt = await httpClient.get<OrderReceipt>(`/orders/${createdOrder!.id}`)
    expect(fetchedReceipt.data.totalEth).toBe('2.158')
    expect(fetchedReceipt.data.itemsSnapshot[0]?.unitPriceEth).toBe('1.19')
  })

  it('rejects stale quote with 409 QUOTE_STALE and preserves cart on wallet reject/disconnect', async () => {
    const queryClient = createAppQueryClient()
    await bootstrapAuthSession(queryClient)
    const session = await performLogin(
      { email: 'alex@kurio.art', password: 'Kurio@2026' },
      queryClient,
    )

    const catalog = await httpClient.get<CatalogResponse>('/nfts')
    const ape = catalog.data.items.find((n) => n.id === 'nft-01')!
    const ed50 = ape.editions.find((e) => e.label === '1/50')!

    await httpClient.put('/cart/items', {
      nftId: ape.id,
      editionId: ed50.id,
      quantity: 1,
      mode: 'set',
    })

    const initialQuote = await httpClient.post<CartQuote>('/cart/quote', {
      network: 'ethereum',
      couponCode: null,
    })

    // Wallet reject preserves cart
    await expect(
      httpClient.post(
        '/orders',
        {
          quoteId: initialQuote.data.quoteId,
          quoteHash: initialQuote.data.quoteHash,
          expectedTotalEth: initialQuote.data.totalEth,
          walletId: 'wallet-alex-1',
          network: 'ethereum',
          walletSimulation: 'reject',
          collectorDisplayName: session.user.displayName,
          collectorUsername: session.user.username,
          collectorEmail: session.user.email,
          purchasedItems: [{ nftId: ape.id, editionId: ed50.id, quantity: 1 }],
        },
        { headers: { 'Idempotency-Key': 'key-reject-1' } },
      ),
    ).rejects.toMatchObject({ response: { status: 422 } })

    const cartAfterReject = await httpClient.get<{ items: unknown[] }>('/cart')
    expect(cartAfterReject.data.items).toHaveLength(1)

    // Live price update invalidates quoteHash -> 409 QUOTE_STALE
    await httpClient.post(`${BASE}/__mock/mutate-nft`, {
      nftId: ape.id,
      editionId: ed50.id,
      priceEth: '1.85',
    })

    try {
      await httpClient.post(
        '/orders',
        {
          quoteId: initialQuote.data.quoteId,
          quoteHash: initialQuote.data.quoteHash,
          expectedTotalEth: initialQuote.data.totalEth,
          walletId: 'wallet-alex-1',
          network: 'ethereum',
          walletSimulation: 'approve',
          collectorDisplayName: session.user.displayName,
          collectorUsername: session.user.username,
          collectorEmail: session.user.email,
          purchasedItems: [{ nftId: ape.id, editionId: ed50.id, quantity: 1 }],
        },
        { headers: { 'Idempotency-Key': 'key-stale-1' } },
      )
      throw new Error('Expected QUOTE_STALE failure')
    } catch (err) {
      expect(parseApiError(err).code).toBe('QUOTE_STALE')
    }
  })

  it('recovers the exact same order after timeout_after_create using the same Idempotency-Key and settles delayed_confirm via Socket.IO', async () => {
    const queryClient = createAppQueryClient()
    await bootstrapAuthSession(queryClient)
    const session = await performLogin(
      { email: 'alex@kurio.art', password: 'Kurio@2026' },
      queryClient,
    )
    clearAllCheckoutStorageForUser(session.user.id)

    // Connect Socket.IO client
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WS connect timeout')), 4000)
      const unsub = realtimeSocket.onStatusChange((status) => {
        if (status === 'connected') {
          clearTimeout(timer)
          unsub()
          resolve()
        }
      })
    })

    const catalog = await httpClient.get<CatalogResponse>('/nfts')
    const ape = catalog.data.items.find((n) => n.id === 'nft-01')!
    const ed50 = ape.editions.find((e) => e.label === '1/50')!

    await httpClient.put('/cart/items', {
      nftId: ape.id,
      editionId: ed50.id,
      quantity: 1,
      mode: 'set',
    })

    const quoteRes = await httpClient.post<CartQuote>('/cart/quote', {
      network: 'polygon',
      couponCode: null,
    })

    // Configure timeout_after_create with fast settlement
    await httpClient.post(`${BASE}/__mock/scenario`, {
      orderSettlementMode: 'timeout_after_create',
      settlementDelayMs: 250,
    })

    const key = getOrCreateIdempotencyKey(
      session.user.id,
      buildOrderFingerprint({
        userId: session.user.id,
        walletId: 'wallet-alex-1',
        network: 'polygon',
        couponCode: null,
        purchasedItems: [{ nftId: ape.id, editionId: ed50.id, quantity: 1 }],
      }),
    )

    const payload = {
      quoteId: quoteRes.data.quoteId,
      quoteHash: quoteRes.data.quoteHash,
      expectedTotalEth: quoteRes.data.totalEth,
      walletId: 'wallet-alex-1',
      network: 'polygon' as const,
      walletSimulation: 'approve' as const,
      collectorDisplayName: session.user.displayName,
      collectorUsername: session.user.username,
      collectorEmail: session.user.email,
      purchasedItems: [{ nftId: ape.id, editionId: ed50.id, quantity: 1 }],
    }

    // 1. First submit hits 503 SERVICE_UNAVAILABLE (server persisted order)
    await expect(
      httpClient.post('/orders', payload, { headers: { 'Idempotency-Key': key } }),
    ).rejects.toMatchObject({ response: { status: 503 } })

    // 2. Retry with identical Idempotency-Key recovers the same pending/confirmed order without duplication
    const recovered = await httpClient.post<OrderReceipt>('/orders', payload, {
      headers: { 'Idempotency-Key': key },
    })
    expect(recovered.status).toBe(200)

    const ordersList = await httpClient.get<{ orders: OrderReceipt[] }>('/orders')
    expect(ordersList.data.orders).toHaveLength(1)
    expect(ordersList.data.orders[0]?.id).toBe(recovered.data.id)

    // 3. Watch order transition to confirmed via Socket.IO / polling
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    const { result } = renderHook(
      () => useOrderDetailQuery(recovered.data.id, { pollWhilePending: true }),
      { wrapper },
    )

    await waitFor(
      () => {
        expect(result.current.data?.status).toBe('confirmed')
      },
      { timeout: 4000 },
    )
    expect(result.current.data?.txHash).toBeTruthy()
  })
})
