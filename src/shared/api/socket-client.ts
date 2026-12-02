import type { QueryClient } from '@tanstack/react-query'
import { io, type Socket } from 'socket.io-client'
import { env } from '@/shared/config/env'
import {
  NftUpdatedEventSchema,
  OrderUpdatedEventSchema,
  type CatalogResponse,
  type NftDetailResponse,
  type NftUpdatedEvent,
  type OrderReceipt,
  type OrderUpdatedEvent,
} from '@/shared/contracts'
import { RuntimeWebSocketTransport } from './socket-transport'

export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

type NftEventSubscriber = (event: NftUpdatedEvent) => void
type OrderEventSubscriber = (event: OrderUpdatedEvent) => void
type StatusSubscriber = (status: RealtimeConnectionStatus) => void

const MAX_EVENT_HISTORY = 500

class RealtimeSocketManager {
  private socket: Socket | null = null
  private queryClient: QueryClient | null = null
  private activeUserId: string | null = null
  private activeToken: string | null = null
  private hasConnectedBefore = false
  private status: RealtimeConnectionStatus = 'disconnected'

  private readonly processedEventIds = new Set<string>()
  private readonly processedEventOrder: string[] = []
  private readonly entityVersions = new Map<string, number>()

  private readonly nftListeners = new Set<NftEventSubscriber>()
  private readonly orderListeners = new Set<OrderEventSubscriber>()
  private readonly statusListeners = new Set<StatusSubscriber>()

  public getStatus(): RealtimeConnectionStatus {
    return this.status
  }

  public getSocket(): Socket | null {
    return this.socket
  }

  public onStatusChange(listener: StatusSubscriber): () => void {
    this.statusListeners.add(listener)
    listener(this.status)
    return () => {
      this.statusListeners.delete(listener)
    }
  }

  public onNftUpdated(listener: NftEventSubscriber): () => void {
    this.nftListeners.add(listener)
    return () => {
      this.nftListeners.delete(listener)
    }
  }

  public onOrderUpdated(listener: OrderEventSubscriber): () => void {
    this.orderListeners.add(listener)
    return () => {
      this.orderListeners.delete(listener)
    }
  }

  public seedKnownEntityVersion(entityKey: string, version: number): void {
    const current = this.entityVersions.get(entityKey) ?? 0
    if (version > current) {
      this.entityVersions.set(entityKey, version)
    }
  }

  public syncSession(options: {
    userId: string | null
    token: string | null
    queryClient: QueryClient
    baseUrl?: string
  }): void {
    const userChanged =
      this.activeUserId !== options.userId || this.activeToken !== options.token

    this.queryClient = options.queryClient

    if (this.socket && !userChanged) {
      return
    }

    if (this.socket) {
      this.disconnect()
    }

    this.activeUserId = options.userId
    this.activeToken = options.token
    this.hasConnectedBefore = false

    const targetUrl =
      options.baseUrl ?? (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000')

    this.setStatus('connecting')

    const socket = io(targetUrl, {
      path: env.wsPath,
      transports: [RuntimeWebSocketTransport as unknown as string],
      auth: options.token ? { token: options.token, userId: options.userId } : undefined,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 4000,
    })

    socket.on('connect', () => {
      const wasReconnect = this.hasConnectedBefore
      this.hasConnectedBefore = true
      this.setStatus('connected')
      if (wasReconnect) {
        this.reconcileActiveResources()
      }
    })

    socket.on('disconnect', () => {
      if (this.socket === socket) {
        this.setStatus('reconnecting')
      }
    })

    socket.on('nft.updated', (payload: unknown) => {
      this.processIncomingNftEvent(payload)
    })

    socket.on('order.updated', (payload: unknown) => {
      this.processIncomingOrderEvent(payload)
    })

    this.socket = socket
  }

  public disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners()
      this.socket.disconnect()
      this.socket = null
    }
    this.activeUserId = null
    this.activeToken = null
    this.hasConnectedBefore = false
    this.entityVersions.clear()
    this.processedEventIds.clear()
    this.processedEventOrder.length = 0
    this.setStatus('disconnected')
  }

  public processIncomingNftEvent(rawPayload: unknown): boolean {
    const parsed = NftUpdatedEventSchema.safeParse(rawPayload)
    if (!parsed.success) {
      return false
    }

    const event = parsed.data
    const entityKey = `nft:${event.entityId}`
    if (!this.shouldAcceptEvent(event.eventId, entityKey, event.version)) {
      return false
    }

    if (this.queryClient) {
      this.applyNftEventToCache(this.queryClient, event)
    }

    for (const listener of this.nftListeners) {
      listener(event)
    }
    return true
  }

  public processIncomingOrderEvent(rawPayload: unknown): boolean {
    const parsed = OrderUpdatedEventSchema.safeParse(rawPayload)
    if (!parsed.success) {
      return false
    }

    const event = parsed.data

    // Strict session isolation: never apply another user's order updates
    if (!this.activeUserId || event.targetUserId !== this.activeUserId) {
      return false
    }

    const entityKey = `order:${event.entityId}`
    if (!this.shouldAcceptEvent(event.eventId, entityKey, event.version)) {
      return false
    }

    if (this.queryClient) {
      this.applyOrderEventToCache(this.queryClient, event)
    }

    for (const listener of this.orderListeners) {
      listener(event)
    }
    return true
  }

  public reconcileActiveResources(): void {
    if (!this.queryClient) return
    void this.queryClient.invalidateQueries({ queryKey: ['nfts'] })
    void this.queryClient.invalidateQueries({ queryKey: ['nft-detail'] })
    void this.queryClient.invalidateQueries({ queryKey: ['cart'] })
    void this.queryClient.invalidateQueries({ queryKey: ['cart-quote'] })
    if (this.activeUserId) {
      void this.queryClient.invalidateQueries({ queryKey: ['orders', this.activeUserId] })
    }
  }

  private shouldAcceptEvent(eventId: string, entityKey: string, incomingVersion: number): boolean {
    if (this.processedEventIds.has(eventId)) {
      return false
    }

    const knownVersion = this.entityVersions.get(entityKey) ?? 0
    if (incomingVersion <= knownVersion) {
      return false
    }

    this.processedEventIds.add(eventId)
    this.processedEventOrder.push(eventId)
    if (this.processedEventOrder.length > MAX_EVENT_HISTORY) {
      const evicted = this.processedEventOrder.shift()
      if (evicted) {
        this.processedEventIds.delete(evicted)
      }
    }

    this.entityVersions.set(entityKey, incomingVersion)
    return true
  }

  private applyNftEventToCache(queryClient: QueryClient, event: NftUpdatedEvent): void {
    queryClient.setQueriesData<CatalogResponse>({ queryKey: ['nfts'] }, (existing) => {
      if (!existing) return existing
      const hasMatch = existing.items.some((item) => item.id === event.payload.nftId)
      if (!hasMatch) return existing

      return {
        ...existing,
        items: existing.items.map((item) =>
          item.id === event.payload.nftId
            ? {
                ...item,
                primaryPriceEth: event.payload.primaryPriceEth,
                editions: event.payload.editions,
                version: event.version,
                updatedAt: event.payload.updatedAt,
              }
            : item,
        ),
      }
    })

    queryClient.setQueriesData<NftDetailResponse>({ queryKey: ['nft-detail'] }, (existing) => {
      if (!existing || existing.nft.id !== event.payload.nftId) {
        return existing
      }
      return {
        ...existing,
        nft: {
          ...existing.nft,
          primaryPriceEth: event.payload.primaryPriceEth,
          editions: event.payload.editions,
          version: event.version,
          updatedAt: event.payload.updatedAt,
        },
      }
    })

    void queryClient.invalidateQueries({ queryKey: ['cart-quote'] })
  }

  private applyOrderEventToCache(queryClient: QueryClient, event: OrderUpdatedEvent): void {
    const userId = event.targetUserId
    const orderId = event.payload.orderId

    queryClient.setQueryData<OrderReceipt>(['orders', userId, orderId], (existing) => {
      if (!existing) return existing
      return {
        ...existing,
        status: event.payload.status,
        txHash: event.payload.txHash,
        explorerUrl: event.payload.explorerUrl,
        failureReason: event.payload.failureReason,
        version: event.version,
        updatedAt: event.payload.updatedAt,
      }
    })

    void queryClient.invalidateQueries({ queryKey: ['orders', userId] })
    if (event.payload.status === 'confirmed') {
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      void queryClient.invalidateQueries({ queryKey: ['cart-quote'] })
      void queryClient.invalidateQueries({ queryKey: ['nfts'] })
      void queryClient.invalidateQueries({ queryKey: ['nft-detail'] })
    }
  }

  private setStatus(nextStatus: RealtimeConnectionStatus): void {
    this.status = nextStatus
    for (const listener of this.statusListeners) {
      listener(nextStatus)
    }
  }
}

export const realtimeSocket = new RealtimeSocketManager()
