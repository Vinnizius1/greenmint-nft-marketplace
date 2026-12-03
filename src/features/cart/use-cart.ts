import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCurrentUser } from '@/features/auth/session-store'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import {
  CartQuoteSchema,
  CartResponseSchema,
  type BlockchainNetwork,
  type CartQuote,
  type CartResponse,
  type UpsertCartItemRequest,
} from '@/shared/contracts'
import { cartPreferencesStore } from './cart-preferences-store'

export function useCartOwnerScope(): string {
  const user = useCurrentUser()
  return user?.id ?? 'guest'
}

export function useCartQuery() {
  const ownerScope = useCartOwnerScope()

  const query = useQuery({
    queryKey: queryKeys.cart.byOwner(ownerScope),
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<CartResponse>('/cart', { signal })
      return CartResponseSchema.parse(response.data)
    },
  })

  const totalQuantity = (query.data?.items ?? []).reduce((acc, item) => acc + item.quantity, 0)

  return {
    ...query,
    ownerScope,
    totalQuantity,
  }
}

export function useCartQuoteQuery(options: {
  network: BlockchainNetwork
  couponCode: string | null
  enabled?: boolean
}) {
  const ownerScope = useCartOwnerScope()

  return useQuery({
    queryKey: queryKeys.cart.quote(ownerScope, options.network, options.couponCode),
    enabled: options.enabled ?? true,
    queryFn: async ({ signal }) => {
      const response = await httpClient.post<CartQuote>(
        '/cart/quote',
        {
          network: options.network,
          couponCode: options.couponCode,
        },
        { signal },
      )
      return CartQuoteSchema.parse(response.data)
    },
  })
}

export function useApplyCouponMutation() {
  const queryClient = useQueryClient()
  const ownerScope = useCartOwnerScope()

  return useMutation({
    mutationFn: async (params: { couponCode: string; network: BlockchainNetwork }) => {
      const normalized = params.couponCode.trim().toUpperCase()
      const response = await httpClient.post<CartQuote>('/cart/quote', {
        couponCode: normalized,
        network: params.network,
      })
      return CartQuoteSchema.parse(response.data)
    },
    onSuccess: (quote, variables) => {
      cartPreferencesStore.setCouponCode(quote.couponCode)
      queryClient.setQueryData(
        queryKeys.cart.quote(ownerScope, variables.network, quote.couponCode),
        quote,
      )
    },
  })
}

export function useUpsertCartItemMutation() {
  const queryClient = useQueryClient()
  const ownerScope = useCartOwnerScope()

  return useMutation({
    mutationFn: async (payload: UpsertCartItemRequest) => {
      const response = await httpClient.put<CartResponse>('/cart/items', payload)
      return CartResponseSchema.parse(response.data)
    },
    onSuccess: (updatedCart) => {
      queryClient.setQueryData(queryKeys.cart.byOwner(ownerScope), updatedCart)
      void queryClient.invalidateQueries({ queryKey: ['cart-quote'] })
    },
  })
}

export function useRemoveCartItemMutation() {
  const queryClient = useQueryClient()
  const ownerScope = useCartOwnerScope()

  return useMutation({
    mutationFn: async (params: { nftId: string; editionId: string }) => {
      const response = await httpClient.delete<CartResponse>(
        `/cart/items/${encodeURIComponent(params.nftId)}/${encodeURIComponent(params.editionId)}`,
      )
      return CartResponseSchema.parse(response.data)
    },
    onSuccess: (updatedCart) => {
      queryClient.setQueryData(queryKeys.cart.byOwner(ownerScope), updatedCart)
      void queryClient.invalidateQueries({ queryKey: ['cart-quote'] })
    },
  })
}
