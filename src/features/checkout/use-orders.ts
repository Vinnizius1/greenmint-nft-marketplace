import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { useCurrentUser } from '@/features/auth/session-store'
import { cartPreferencesStore } from '@/features/cart/cart-preferences-store'
import { httpClient } from '@/shared/api/http-client'
import { queryKeys } from '@/shared/api/query-keys'
import { realtimeSocket } from '@/shared/api/socket-client'
import {
  OrderReceiptSchema,
  type CreateOrderRequest,
  type OrderReceipt,
} from '@/shared/contracts'
import { clearAllCheckoutStorageForUser } from './checkout-storage'

export function useOrdersListQuery(enabled = true) {
  const user = useCurrentUser()
  const userId = user?.id ?? ''

  return useQuery({
    queryKey: queryKeys.orders.list(userId),
    enabled: Boolean(userId) && enabled,
    queryFn: async ({ signal }) => {
      const response = await httpClient.get<{ orders: OrderReceipt[] }>('/orders', { signal })
      const orders = z.array(OrderReceiptSchema).parse(response.data.orders)
      for (const order of orders) {
        realtimeSocket.seedKnownEntityVersion(`order:${order.id}`, order.version)
      }
      return orders
    },
  })
}

export function useOrderDetailQuery(
  orderId: string | null | undefined,
  options?: { pollWhilePending?: boolean },
) {
  const user = useCurrentUser()
  const userId = user?.id ?? ''
  const targetId = orderId ?? ''

  return useQuery<OrderReceipt>({
    queryKey: queryKeys.orders.detail(userId, targetId),
    enabled: Boolean(userId && targetId),
    refetchInterval: (query) => {
      if (!options?.pollWhilePending) return false
      const current = query.state.data
      if (!current || current.status !== 'pending') return false
      return realtimeSocket.getStatus() === 'connected' ? 4000 : 1200
    },
    queryFn: async ({ signal }): Promise<OrderReceipt> => {
      const response = await httpClient.get<OrderReceipt>(
        `/orders/${encodeURIComponent(targetId)}`,
        { signal },
      )
      const order = OrderReceiptSchema.parse(response.data)
      realtimeSocket.seedKnownEntityVersion(`order:${order.id}`, order.version)
      return order
    },
  })
}

export function useCreateOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (params: { payload: CreateOrderRequest; idempotencyKey: string }) => {
      const response = await httpClient.post<OrderReceipt>('/orders', params.payload, {
        headers: {
          'Idempotency-Key': params.idempotencyKey,
        },
      })
      return OrderReceiptSchema.parse(response.data)
    },
    onSuccess: (order) => {
      realtimeSocket.seedKnownEntityVersion(`order:${order.id}`, order.version)
      queryClient.setQueryData(queryKeys.orders.detail(order.userId, order.id), order)
      void queryClient.invalidateQueries({ queryKey: queryKeys.orders.list(order.userId) })

      if (order.status === 'confirmed') {
        void queryClient.invalidateQueries({ queryKey: ['cart'] })
        void queryClient.invalidateQueries({ queryKey: ['cart-quote'] })
        void queryClient.invalidateQueries({ queryKey: ['nfts'] })
        void queryClient.invalidateQueries({ queryKey: ['nft-detail'] })
        cartPreferencesStore.clear()
        clearAllCheckoutStorageForUser(order.userId)
      }
    },
  })
}
