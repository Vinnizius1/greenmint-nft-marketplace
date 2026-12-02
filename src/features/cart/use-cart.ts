import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCurrentUser } from '@/features/auth/session-store'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import {
  CartResponseSchema,
  type CartResponse,
  type UpsertCartItemRequest,
} from '@/shared/contracts'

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
