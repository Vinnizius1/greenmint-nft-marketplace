import { http, HttpResponse } from 'msw'
import {
  CreateOrderRequestSchema,
  type OrderReceipt,
  type OrderUpdatedEvent,
} from '@/shared/contracts'
import {
  applyConfirmedOrderStockAndCartDeduction,
  buildQuoteForOwner,
  claimPendingSettlement,
  computeDeterministicHash,
  getMockDb,
  jsonError,
  nextEventId,
  registerSettlementTimer,
  releasePendingSettlement,
  resolveAuthenticatedUser,
  saveMockDb,
  unregisterSettlementTimer,
} from '../db'
import { applyNetworkScenario } from '../scenarios'
import { broadcastRealtimeEvent } from '../ws-hub'

function buildTxHash(orderId: string): string {
  const hex = computeDeterministicHash(orderId) + computeDeterministicHash(`tx:${orderId}`)
  return `0x${hex.slice(0, 4).toUpperCase()}...${hex.slice(-4).toUpperCase()}`
}

function settlePendingOrderNow(orderId: string, outcome: 'confirmed' | 'rejected'): void {
  releasePendingSettlement(orderId)
  const db = getMockDb()
  delete db.pendingSettlements[orderId]

  const order = db.orders.find((o) => o.id === orderId)
  if (!order || order.status !== 'pending') {
    saveMockDb(db)
    return
  }

  const now = new Date().toISOString()
  if (outcome === 'confirmed') {
    // Final stock safety guard at settlement time
    const hasStock = order.itemsSnapshot.every((item) => {
      const nft = db.nfts.find((n) => n.id === item.nftId)
      const ed = nft?.editions.find((e) => e.id === item.editionId)
      return Boolean(ed && ed.availableSupply >= item.quantity)
    })

    if (hasStock) {
      order.status = 'confirmed'
      order.txHash = buildTxHash(order.id)
      order.explorerUrl = `https://etherscan.io/tx/${computeDeterministicHash(order.id)}a91fe82c`
      order.failureReason = null
      applyConfirmedOrderStockAndCartDeduction(db, order)
    } else {
      order.status = 'rejected'
      order.failureReason = 'Estoque indisponível durante a confirmação na rede.'
    }
  } else {
    order.status = 'rejected'
    order.failureReason = 'Transação recusada pela rede simulada.'
  }

  order.version += 1
  order.updatedAt = now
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
}

function scheduleSettlementTimeout(
  orderId: string,
  delayMs: number,
  outcome: 'confirmed' | 'rejected',
): void {
  if (!claimPendingSettlement(orderId)) {
    return
  }

  const timer = setTimeout(() => {
    unregisterSettlementTimer(timer)
    settlePendingOrderNow(orderId, outcome)
  }, delayMs)

  registerSettlementTimer(timer)
}

function scheduleDelayedSettlement(
  orderId: string,
  delayMs: number,
  outcome: 'confirmed' | 'rejected',
): void {
  const db = getMockDb()
  db.pendingSettlements[orderId] = {
    outcome,
    settleAt: Date.now() + delayMs,
  }
  saveMockDb(db)
  scheduleSettlementTimeout(orderId, delayMs, outcome)
}

export function resumePendingSettlements(): void {
  const db = getMockDb()
  const entries = Object.entries(db.pendingSettlements)
  if (entries.length === 0) return

  let mutated = false
  for (const [orderId, info] of entries) {
    const order = db.orders.find((o) => o.id === orderId)
    if (!order || order.status !== 'pending') {
      delete db.pendingSettlements[orderId]
      releasePendingSettlement(orderId)
      mutated = true
      continue
    }
    const remainingMs = Math.max(150, info.settleAt - Date.now())
    scheduleSettlementTimeout(orderId, remainingMs, info.outcome)
  }

  if (mutated) {
    saveMockDb(db)
  }
}

export const ordersHandlers = [
  http.post('*/api/v1/orders', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Faça login para finalizar sua compra.')
    }

    const idempotencyKey = request.headers.get('Idempotency-Key')?.trim()
    if (!idempotencyKey) {
      return jsonError(422, 'VALIDATION_ERROR', 'Cabeçalho Idempotency-Key é obrigatório.')
    }

    const body = await request.json().catch(() => null)
    const parsed = CreateOrderRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Dados de pagamento inválidos.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const payloadHash = computeDeterministicHash(
      JSON.stringify({
        userId: auth.user.id,
        walletId: parsed.data.walletId,
        network: parsed.data.network,
        couponCode: parsed.data.couponCode ?? null,
        purchasedItems: parsed.data.purchasedItems,
      }),
    )

    const idempStorageKey = `${auth.user.id}::${idempotencyKey}`
    const existingIdemp = db.idempotency[idempStorageKey]
    if (existingIdemp) {
      if (existingIdemp.payloadHash !== payloadHash) {
        return jsonError(
          409,
          'IDEMPOTENCY_CONFLICT',
          'Esta Idempotency-Key já foi usada com um conteúdo de pedido diferente.',
        )
      }

      const existingOrder = db.orders.find((o) => o.id === existingIdemp.orderId)
      if (existingOrder) {
        return HttpResponse.json(existingOrder, { status: 200 })
      }
    }

    if (parsed.data.walletSimulation === 'disconnect') {
      return jsonError(
        422,
        'WALLET_DISCONNECTED',
        'A carteira foi desconectada antes da assinatura. Reconecte e tente novamente.',
      )
    }

    if (parsed.data.walletSimulation === 'reject') {
      return jsonError(
        422,
        'WALLET_REJECTED',
        'Assinatura recusada na carteira conectada. Nenhum item foi removido.',
      )
    }

    const wallet = db.wallets.find(
      (w) => w.id === parsed.data.walletId && w.userId === auth.user.id,
    )
    if (!wallet) {
      return jsonError(404, 'NOT_FOUND', 'Carteira selecionada não encontrada para este usuário.')
    }

    // Revalidate live cart quote against current catalog prices & stock
    const quoteResult = buildQuoteForOwner(
      db,
      auth.user.id,
      parsed.data.network,
      parsed.data.couponCode ?? null,
    )
    if (!quoteResult.ok) {
      return jsonError(quoteResult.status, quoteResult.code, quoteResult.message)
    }

    const liveQuote = quoteResult.quote
    if (liveQuote.items.length === 0) {
      return jsonError(422, 'VALIDATION_ERROR', 'Seu carrinho está vazio.')
    }

    if (liveQuote.hasStockConflict) {
      return jsonError(
        409,
        'OUT_OF_STOCK',
        'A disponibilidade de um ou mais NFTs mudou. Revise seu carrinho.',
      )
    }

    if (
      liveQuote.quoteHash !== parsed.data.quoteHash ||
      liveQuote.totalEth !== parsed.data.expectedTotalEth
    ) {
      return jsonError(
        409,
        'QUOTE_STALE',
        'Preço, cupom ou taxas foram atualizados durante o checkout. Confirme a nova cotação.',
      )
    }

    const now = new Date().toISOString()
    const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const settlementMode = db.scenario.orderSettlementMode
    const isInstantConfirm = settlementMode === 'instant_confirm'

    const newOrder: OrderReceipt = {
      id: orderId,
      userId: auth.user.id,
      idempotencyKey,
      status: isInstantConfirm ? 'confirmed' : 'pending',
      failureReason: null,
      txHash: isInstantConfirm ? buildTxHash(orderId) : null,
      explorerUrl: isInstantConfirm
        ? `https://etherscan.io/tx/${computeDeterministicHash(orderId)}a91fe82c`
        : null,
      walletSnapshot: {
        walletId: wallet.id,
        label: wallet.label,
        provider: wallet.provider,
        address: wallet.address,
      },
      network: parsed.data.network,
      collectorSnapshot: {
        displayName: parsed.data.collectorDisplayName,
        username: parsed.data.collectorUsername,
        email: parsed.data.collectorEmail,
        ensName: parsed.data.collectorEnsName,
        note: parsed.data.collectorNote,
      },
      itemsSnapshot: liveQuote.items.map((item) => ({
        nftId: item.nftId,
        tokenId: item.tokenId,
        title: item.title,
        imageUrl: item.imageUrl,
        editionId: item.editionId,
        editionLabel: item.editionLabel,
        quantity: item.quantity,
        unitPriceEth: item.unitPriceEth,
        lineTotalEth: item.lineTotalEth,
      })),
      subtotalEth: liveQuote.subtotalEth,
      discountEth: liveQuote.discountEth,
      couponCode: liveQuote.couponCode,
      networkFeeEth: liveQuote.networkFeeEth,
      totalEth: liveQuote.totalEth,
      version: 1,
      createdAt: now,
      updatedAt: now,
    }

    db.orders.unshift(newOrder)
    db.idempotency[idempStorageKey] = {
      key: idempotencyKey,
      userId: auth.user.id,
      payloadHash,
      orderId: newOrder.id,
    }

    if (isInstantConfirm) {
      applyConfirmedOrderStockAndCartDeduction(db, newOrder)
    }

    saveMockDb(db)

    if (settlementMode === 'timeout_after_create') {
      // Simulate server persisted the order, will settle via Socket.IO, but HTTP response failed/timed out
      scheduleDelayedSettlement(newOrder.id, db.scenario.settlementDelayMs, 'confirmed')
      db.scenario.orderSettlementMode = 'instant_confirm'
      saveMockDb(db)
      return jsonError(
        503,
        'SERVICE_UNAVAILABLE',
        'Timeout após envio do pedido. Reenvie para recuperar o mesmo pedido com segurança.',
        { retryable: true },
      )
    }

    if (settlementMode === 'delayed_confirm') {
      scheduleDelayedSettlement(newOrder.id, db.scenario.settlementDelayMs, 'confirmed')
    } else if (settlementMode === 'delayed_reject') {
      scheduleDelayedSettlement(newOrder.id, db.scenario.settlementDelayMs, 'rejected')
    }

    return HttpResponse.json(newOrder, { status: 201 })
  }),

  http.get('*/api/v1/orders', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Faça login para visualizar seus pedidos.')
    }

    resumePendingSettlements()
    const db = getMockDb()
    const orders = db.orders.filter((o) => o.userId === auth.user.id)
    return HttpResponse.json({ orders })
  }),

  http.get('*/api/v1/orders/:orderId', async ({ request, params }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Faça login para visualizar este pedido.')
    }

    resumePendingSettlements()
    const orderId = String(params['orderId'] ?? '')
    const db = getMockDb()
    const order = db.orders.find((o) => o.id === orderId)

    if (!order) {
      return jsonError(404, 'NOT_FOUND', 'Pedido não encontrado.')
    }

    if (order.userId !== auth.user.id) {
      return jsonError(403, 'FORBIDDEN', 'Você não tem permissão para acessar este pedido.')
    }

    return HttpResponse.json(order)
  }),
]
