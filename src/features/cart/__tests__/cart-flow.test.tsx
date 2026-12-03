// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { bootstrapAuthSession, performLogin } from '@/features/auth/auth-service'
import { sessionStore } from '@/features/auth/session-store'
import { cartPreferencesStore, useCartPreferences } from '@/features/cart/cart-preferences-store'
import {
  useApplyCouponMutation,
  useCartQuery,
  useCartQuoteQuery,
  useRemoveCartItemMutation,
  useUpsertCartItemMutation,
} from '@/features/cart/use-cart'
import { handlers } from '@/mocks/handlers'
import { clearActiveSocketClients } from '@/mocks/ws-hub'
import { httpClient, setGuestSessionId } from '@/shared/api/http-client'
import { createAppQueryClient } from '@/shared/api/query-client'
import { realtimeSocket } from '@/shared/api/socket-client'
import type { CatalogResponse, NftUpdatedEvent } from '@/shared/contracts'

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ href: '/cart' }),
}))

const BASE = 'http://localhost:3000'
const server = setupServer(...handlers)

describe('Fatia 5 — Cart BigInt Quoting, Coupons, Guest->User Merge & Live nft.updated', () => {
  beforeAll(() => {
    httpClient.defaults.baseURL = `${BASE}/api/v1`
    server.listen({ onUnhandledRequest: 'error' })
  })

  beforeEach(async () => {
    window.localStorage.clear()
    window.sessionStorage.clear()
    sessionStore.clearSession()
    cartPreferencesStore.clear()
    setGuestSessionId('vitest-guest-cart')
    await httpClient.post(`${BASE}/__mock/reset`)
  })

  afterEach(() => {
    realtimeSocket.disconnect()
    clearActiveSocketClients()
  })

  afterAll(() => {
    server.close()
  })

  it('computes BigInt quotes, applies KURIO10/GENESIS20, rejects EXPIRED50 inline, and respects stock limits', async () => {
    const queryClient = createAppQueryClient()
    await bootstrapAuthSession(queryClient)

    const catalogRes = await httpClient.get<CatalogResponse>('/nfts')
    const ape = catalogRes.data.items.find((n) => n.id === 'nft-01')!
    const ed50 = ape.editions.find((e) => e.label === '1/50')!

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(
      () => {
        const prefs = useCartPreferences()
        const cart = useCartQuery()
        const quote = useCartQuoteQuery({
          network: prefs.network,
          couponCode: prefs.couponCode,
          enabled: (cart.data?.items.length ?? 0) > 0,
        })
        const upsert = useUpsertCartItemMutation()
        const remove = useRemoveCartItemMutation()
        const applyCoupon = useApplyCouponMutation()
        return { prefs, cart, quote, upsert, remove, applyCoupon }
      },
      { wrapper },
    )

    await waitFor(() => expect(result.current.cart.isSuccess).toBe(true))

    // Add 2 units of Emerald Ape #042 (1.19 ETH each => 2.38 ETH subtotal + 0.016 ETH fee = 2.396 ETH)
    await act(async () => {
      await result.current.upsert.mutateAsync({
        nftId: ape.id,
        editionId: ed50.id,
        quantity: 2,
        mode: 'set',
      })
    })

    await waitFor(() => expect(result.current.quote.data?.subtotalEth).toBe('2.38'))
    expect(result.current.quote.data?.totalEth).toBe('2.396')

    // Apply KURIO10 (10% of 2.38 = 0.238 => discounted 2.142 + 0.016 = 2.158)
    await act(async () => {
      await result.current.applyCoupon.mutateAsync({
        couponCode: 'kurio10',
        network: 'ethereum',
      })
    })

    await waitFor(() => expect(result.current.quote.data?.couponCode).toBe('KURIO10'))
    expect(result.current.quote.data?.discountEth).toBe('0.238')
    expect(result.current.quote.data?.totalEth).toBe('2.158')

    // Apply GENESIS20 (20% of 2.38 = 0.476 => discounted 1.904 + 0.016 = 1.92)
    await act(async () => {
      await result.current.applyCoupon.mutateAsync({
        couponCode: 'GENESIS20',
        network: 'ethereum',
      })
    })

    await waitFor(() => expect(result.current.quote.data?.couponCode).toBe('GENESIS20'))
    expect(result.current.quote.data?.discountEth).toBe('0.476')
    expect(result.current.quote.data?.totalEth).toBe('1.92')

    // Reject EXPIRED50 without wiping out the currently active GENESIS20 quote
    await act(async () => {
      await expect(
        result.current.applyCoupon.mutateAsync({
          couponCode: 'EXPIRED50',
          network: 'ethereum',
        }),
      ).rejects.toThrow()
    })
    expect(result.current.prefs.couponCode).toBe('GENESIS20')
    expect(result.current.quote.data?.totalEth).toBe('1.92')

    // Attempt exceeding available supply (409 OUT_OF_STOCK)
    await act(async () => {
      await expect(
        result.current.upsert.mutateAsync({
          nftId: ape.id,
          editionId: ed50.id,
          quantity: ed50.availableSupply + 10,
          mode: 'set',
        }),
      ).rejects.toThrow()
    })

    // Remove item cleanly
    await act(async () => {
      await result.current.remove.mutateAsync({ nftId: ape.id, editionId: ed50.id })
    })
    await waitFor(() => expect(result.current.cart.data?.items).toHaveLength(0))
  })

  it('preserves guest cart + coupon on login merge and reflects live nft.updated changes', async () => {
    const queryClient = createAppQueryClient()
    await bootstrapAuthSession(queryClient)

    const catalogRes = await httpClient.get<CatalogResponse>('/nfts')
    const ape = catalogRes.data.items.find((n) => n.id === 'nft-01')!
    const ed50 = ape.editions.find((e) => e.label === '1/50')!

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(
      () => {
        const prefs = useCartPreferences()
        const cart = useCartQuery()
        const quote = useCartQuoteQuery({
          network: prefs.network,
          couponCode: prefs.couponCode,
          enabled: (cart.data?.items.length ?? 0) > 0,
        })
        const upsert = useUpsertCartItemMutation()
        const applyCoupon = useApplyCouponMutation()
        return { prefs, cart, quote, upsert, applyCoupon }
      },
      { wrapper },
    )

    await waitFor(() => expect(result.current.cart.isSuccess).toBe(true))

    // Guest adds 2 units + applies KURIO10
    await act(async () => {
      await result.current.upsert.mutateAsync({
        nftId: ape.id,
        editionId: ed50.id,
        quantity: 2,
        mode: 'set',
      })
      await result.current.applyCoupon.mutateAsync({
        couponCode: 'KURIO10',
        network: 'ethereum',
      })
    })

    // Login as Alex -> guest cart merges and KURIO10 stays active
    await act(async () => {
      await performLogin({ email: 'alex@kurio.art', password: 'Kurio@2026' }, queryClient)
    })

    await waitFor(() => {
      expect(result.current.cart.ownerScope).toBe('user-alex')
      expect(result.current.cart.data?.items[0]?.quantity).toBe(2)
      expect(result.current.prefs.couponCode).toBe('KURIO10')
    })

    // Trigger live nft.updated on MSW (price 1.19 -> 2.00 ETH, supply drops to 1 < qty 2)
    const mutateRes = await httpClient.post<{ event: NftUpdatedEvent }>(`${BASE}/__mock/mutate-nft`, {
      nftId: ape.id,
      editionId: ed50.id,
      priceEth: '2.00',
      availableSupply: 1,
    })

    act(() => {
      realtimeSocket.processIncomingNftEvent(mutateRes.data.event)
    })

    await waitFor(() => {
      expect(result.current.quote.data?.hasPriceChange).toBe(true)
      expect(result.current.quote.data?.hasStockConflict).toBe(true)
      expect(result.current.quote.data?.items[0]?.unitPriceEth).toBe('2.00')
      expect(result.current.quote.data?.items[0]?.availableSupply).toBe(1)
    })
  })
})
