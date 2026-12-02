import { http, HttpResponse } from 'msw'
import {
  MergeCartRequestSchema,
  QuoteRequestSchema,
  UpsertCartItemRequestSchema,
} from '@/shared/contracts'
import {
  buildQuoteForOwner,
  getMockDb,
  jsonError,
  resolveAuthenticatedUser,
  resolveCartOwnerKey,
  saveMockDb,
} from '../db'
import { applyNetworkScenario } from '../scenarios'

export const cartHandlers = [
  http.get('*/api/v1/cart', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request)
    if (errorResponse) return errorResponse

    const db = getMockDb()
    const { ownerKey } = resolveCartOwnerKey(request)
    const items = db.cartsByOwner[ownerKey] ?? []

    return HttpResponse.json({
      ownerKey,
      items,
      updatedAt: new Date().toISOString(),
    })
  }),

  http.put('*/api/v1/cart/items', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request)
    if (errorResponse) return errorResponse

    const body = await request.json().catch(() => null)
    const parsed = UpsertCartItemRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Item de carrinho inválido.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const nft = db.nfts.find((n) => n.id === parsed.data.nftId)
    const edition = nft?.editions.find((e) => e.id === parsed.data.editionId)
    if (!nft || !edition) {
      return jsonError(404, 'NOT_FOUND', 'NFT ou edição não encontrados.')
    }

    if (edition.availableSupply <= 0) {
      return jsonError(409, 'OUT_OF_STOCK', 'Esta edição está esgotada no momento.')
    }

    const { ownerKey } = resolveCartOwnerKey(request)
    const currentItems = [...(db.cartsByOwner[ownerKey] ?? [])]
    const existingIdx = currentItems.findIndex(
      (i) => i.nftId === parsed.data.nftId && i.editionId === parsed.data.editionId,
    )

    const existingQty = existingIdx >= 0 ? (currentItems[existingIdx]?.quantity ?? 0) : 0
    const desiredQty =
      parsed.data.mode === 'increment' ? existingQty + parsed.data.quantity : parsed.data.quantity

    if (desiredQty > edition.availableSupply) {
      return jsonError(
        409,
        'OUT_OF_STOCK',
        `Quantidade solicitada excede o limite disponível (${edition.availableSupply}).`,
      )
    }

    const updatedItem = {
      nftId: nft.id,
      editionId: edition.id,
      quantity: desiredQty,
      addedUnitPriceEth: edition.priceEth,
      addedAt: existingIdx >= 0 ? (currentItems[existingIdx]?.addedAt ?? new Date().toISOString()) : new Date().toISOString(),
    }

    if (existingIdx >= 0) {
      currentItems[existingIdx] = updatedItem
    } else {
      currentItems.push(updatedItem)
    }

    db.cartsByOwner[ownerKey] = currentItems
    saveMockDb(db)

    return HttpResponse.json({
      ownerKey,
      items: currentItems,
      updatedAt: new Date().toISOString(),
    })
  }),

  http.delete('*/api/v1/cart/items/:nftId/:editionId', async ({ request, params }) => {
    const { errorResponse } = await applyNetworkScenario(request)
    if (errorResponse) return errorResponse

    const nftId = String(params['nftId'] ?? '')
    const editionId = String(params['editionId'] ?? '')

    const db = getMockDb()
    const { ownerKey } = resolveCartOwnerKey(request)
    const nextItems = (db.cartsByOwner[ownerKey] ?? []).filter(
      (i) => !(i.nftId === nftId && i.editionId === editionId),
    )

    db.cartsByOwner[ownerKey] = nextItems
    saveMockDb(db)

    return HttpResponse.json({
      ownerKey,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    })
  }),

  http.post('*/api/v1/cart/merge', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request, { requireAuth: true })
    if (errorResponse) return errorResponse

    const auth = resolveAuthenticatedUser(request)
    if (!auth) {
      return jsonError(401, 'UNAUTHORIZED', 'Autenticação necessária para mesclar carrinho.')
    }

    const body = await request.json().catch(() => ({}))
    const parsed = MergeCartRequestSchema.safeParse(body)
    const guestIdHeader = request.headers.get('X-Guest-Session-Id')?.trim()
    const guestOwnerKey = parsed.success && parsed.data.guestOwnerKey
      ? parsed.data.guestOwnerKey
      : guestIdHeader
        ? `guest:${guestIdHeader}`
        : 'guest:default'

    const db = getMockDb()
    const guestItems = db.cartsByOwner[guestOwnerKey] ?? []
    const userItems = [...(db.cartsByOwner[auth.user.id] ?? [])]

    for (const guestItem of guestItems) {
      const nft = db.nfts.find((n) => n.id === guestItem.nftId)
      const edition = nft?.editions.find((e) => e.id === guestItem.editionId)
      if (!nft || !edition || edition.availableSupply <= 0) {
        continue
      }

      const existingIdx = userItems.findIndex(
        (u) => u.nftId === guestItem.nftId && u.editionId === guestItem.editionId,
      )
      if (existingIdx >= 0) {
        const currentItem = userItems[existingIdx]!
        const mergedQty = Math.min(edition.availableSupply, currentItem.quantity + guestItem.quantity)
        userItems[existingIdx] = {
          ...currentItem,
          quantity: mergedQty,
        }
      } else {
        userItems.push({
          ...guestItem,
          quantity: Math.min(edition.availableSupply, guestItem.quantity),
        })
      }
    }

    db.cartsByOwner[auth.user.id] = userItems
    delete db.cartsByOwner[guestOwnerKey]
    saveMockDb(db)

    return HttpResponse.json({
      ownerKey: auth.user.id,
      items: userItems,
      updatedAt: new Date().toISOString(),
    })
  }),

  http.post('*/api/v1/cart/quote', async ({ request }) => {
    const { errorResponse } = await applyNetworkScenario(request)
    if (errorResponse) return errorResponse

    const body = await request.json().catch(() => ({}))
    const parsed = QuoteRequestSchema.safeParse(body)
    if (!parsed.success) {
      return jsonError(422, 'VALIDATION_ERROR', 'Parâmetros de cotação inválidos.', {
        fieldErrors: parsed.error.flatten().fieldErrors,
      })
    }

    const db = getMockDb()
    const { ownerKey } = resolveCartOwnerKey(request)
    const quoteResult = buildQuoteForOwner(
      db,
      ownerKey,
      parsed.data.network,
      parsed.data.couponCode ?? null,
    )

    if (!quoteResult.ok) {
      return jsonError(quoteResult.status, quoteResult.code, quoteResult.message)
    }

    return HttpResponse.json(quoteResult.quote)
  }),
]
