import { http, HttpResponse } from 'msw'
import { z } from 'zod'
import {
  EthDecimalSchema,
  MockScenarioStateSchema,
  NftUpdatedEventSchema,
  OrderUpdatedEventSchema,
  type NftUpdatedEvent,
  type OrderUpdatedEvent,
} from '@/shared/contracts'
import {
  applyConfirmedOrderStockAndCartDeduction,
  computeDeterministicHash,
  getMockDb,
  jsonError,
  nextEventId,
  releasePendingSettlement,
  resetMockState,
  saveMockDb,
} from '../db'
import { broadcastRealtimeEvent, disconnectAllSocketClients } from '../ws-hub'

const MutateNftRequestSchema = z.object({
  nftId: z.string().min(1),
  editionId: z.string().optional(),
  priceEth: EthDecimalSchema.optional(),
  availableSupply: z.number().int().min(0).optional(),
})

const SettleOrderRequestSchema = z.object({
  orderId: z.string().min(1),
  status: z.enum(['confirmed', 'rejected']),
  failureReason: z.string().optional(),
})

export const scenarioHandlers = [
  http.get('*/__mock/scenario', () => {
    const db = getMockDb()
    return HttpResponse.json(db.scenario)
  }),

  http.post('*/__mock/scenario', async ({ request }) => {
    const body = await request.json().catch(() => ({}))
    const db = getMockDb()
    const merged = { ...db.scenario, ...(typeof body === 'object' && body ? body : {}) }
    const parsed = MockScenarioStateSchema.safeParse(merged)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Configuração de cenário inválida.')
    }

    db.scenario = parsed.data
    saveMockDb(db)
    return HttpResponse.json(db.scenario)
  }),

  http.post('*/__mock/reset', () => {
    const seeded = resetMockState()
    return HttpResponse.json({
      reset: true,
      scenario: seeded.scenario,
      nftCount: seeded.nfts.length,
    })
  }),

  http.post('*/__mock/mutate-nft', async ({ request }) => {
    const body = await request.json().catch(() => null)
    const parsed = MutateNftRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Parâmetros inválidos para mutação de NFT.')
    }

    const db = getMockDb()
    const nft = db.nfts.find((n) => n.id === parsed.data.nftId)
    if (!nft) {
      return jsonError(404, 'NOT_FOUND', 'NFT não encontrado para mutação.')
    }

    const targetEdition = parsed.data.editionId
      ? nft.editions.find((e) => e.id === parsed.data.editionId)
      : nft.editions.find((e) => e.label === '1/50') ?? nft.editions[0]

    if (!targetEdition) {
      return jsonError(404, 'NOT_FOUND', 'Edição não encontrada.')
    }

    if (parsed.data.priceEth !== undefined) {
      targetEdition.priceEth = parsed.data.priceEth
      if (targetEdition.label === '1/50' || nft.editions[0]?.id === targetEdition.id) {
        nft.primaryPriceEth = parsed.data.priceEth
      }
    }

    if (parsed.data.availableSupply !== undefined) {
      targetEdition.availableSupply = parsed.data.availableSupply
    }

    const now = new Date().toISOString()
    nft.version += 1
    nft.updatedAt = now
    saveMockDb(db)

    const eventPayload: NftUpdatedEvent = {
      eventType: 'nft.updated',
      eventId: nextEventId('nft'),
      entityId: nft.id,
      version: nft.version,
      occurredAt: now,
      payload: {
        nftId: nft.id,
        primaryPriceEth: nft.primaryPriceEth,
        editions: nft.editions,
        updatedAt: now,
      },
    }

    broadcastRealtimeEvent('nft.updated', eventPayload)
    return HttpResponse.json({ nft, event: eventPayload })
  }),

  http.post('*/__mock/settle-order', async ({ request }) => {
    const body = await request.json().catch(() => null)
    const parsed = SettleOrderRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Parâmetros inválidos para liquidação de pedido.')
    }

    const db = getMockDb()
    const order = db.orders.find((o) => o.id === parsed.data.orderId)
    if (!order) {
      return jsonError(404, 'NOT_FOUND', 'Pedido não encontrado.')
    }

    // Terminal orders cannot regress
    if (order.status === 'confirmed' || order.status === 'rejected') {
      return HttpResponse.json({ order, alreadyTerminal: true })
    }

    const now = new Date().toISOString()
    if (parsed.data.status === 'confirmed') {
      order.status = 'confirmed'
      order.failureReason = null
      const hash = computeDeterministicHash(order.id)
      order.txHash = `0x${hash.slice(0, 4).toUpperCase()}...${hash.slice(-4).toUpperCase()}`
      order.explorerUrl = `https://etherscan.io/tx/${hash}a91fe82c`
      applyConfirmedOrderStockAndCartDeduction(db, order)
    } else {
      order.status = 'rejected'
      order.failureReason =
        parsed.data.failureReason ?? 'Transação recusada pela simulação.'
    }

    order.version += 1
    order.updatedAt = now
    delete db.pendingSettlements[order.id]
    releasePendingSettlement(order.id)
    saveMockDb(db)

    const eventPayload: OrderUpdatedEvent = {
      eventType: 'order.updated',
      eventId: nextEventId('ord'),
      entityId: order.id,
      targetUserId: order.userId,
      version: order.version,
      occurredAt: now,
      payload: {
        orderId: order.id,
        status: order.status,
        txHash: order.txHash,
        explorerUrl: order.explorerUrl,
        failureReason: order.failureReason,
        updatedAt: now,
      },
    }

    broadcastRealtimeEvent('order.updated', eventPayload)
    return HttpResponse.json({ order, event: eventPayload })
  }),

  http.post('*/__mock/emit-event', async ({ request }) => {
    const body = await request.json().catch(() => null)
    const parsed = z.union([NftUpdatedEventSchema, OrderUpdatedEventSchema]).safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Payload de evento Socket.IO inválido.')
    }

    broadcastRealtimeEvent(parsed.data.eventType, parsed.data)
    return HttpResponse.json({ emitted: true, event: parsed.data })
  }),

  http.post('*/__mock/drop-ws', () => {
    const closed = disconnectAllSocketClients()
    return HttpResponse.json({ closed })
  }),
]
