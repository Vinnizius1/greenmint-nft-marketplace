import { HttpResponse } from 'msw'
import {
  NETWORK_FEE_ETH,
  type ApiErrorCode,
  type BlockchainNetwork,
  type CartQuote,
  type OrderReceipt,
  type QuoteLineItem,
  type UserProfile,
} from '@/shared/contracts'
import {
  addEth,
  applyDiscountBps,
  multiplyEthByQuantity,
} from '@/shared/lib/eth-math'
import { createSeedDatabase, type MockDatabaseState } from './seed'

const STORAGE_KEY = 'kurio.mock.db.v1'

let memoryDb: MockDatabaseState | null = null
const activeSettlementTimers = new Set<ReturnType<typeof setTimeout>>()
const activePendingSettlementIds = new Set<string>()

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
  } catch {
    return false
  }
}

export function getMockDb(): MockDatabaseState {
  if (hasLocalStorage()) {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as MockDatabaseState
        if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.nfts)) {
          if (!parsed.pendingSettlements) {
            parsed.pendingSettlements = {}
          }
          memoryDb = parsed
          return parsed
        }
      } catch {
        // Corrupted local cache falls back cleanly to seed
      }
    }
  }

  if (!memoryDb) {
    memoryDb = createSeedDatabase()
    saveMockDb(memoryDb)
  }

  return memoryDb
}

export function saveMockDb(db: MockDatabaseState): void {
  memoryDb = db
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }
}

export function resetMockState(): MockDatabaseState {
  for (const timer of activeSettlementTimers) {
    clearTimeout(timer)
  }
  activeSettlementTimers.clear()
  activePendingSettlementIds.clear()

  const seeded = createSeedDatabase()
  saveMockDb(seeded)
  return seeded
}

export function claimPendingSettlement(orderId: string): boolean {
  if (activePendingSettlementIds.has(orderId)) {
    return false
  }
  activePendingSettlementIds.add(orderId)
  return true
}

export function releasePendingSettlement(orderId: string): void {
  activePendingSettlementIds.delete(orderId)
}

export function registerSettlementTimer(timer: ReturnType<typeof setTimeout>): void {
  activeSettlementTimers.add(timer)
}

export function unregisterSettlementTimer(timer: ReturnType<typeof setTimeout>): void {
  activeSettlementTimers.delete(timer)
}

export function nextEventId(prefix = 'evt'): string {
  const db = getMockDb()
  db.eventSeq += 1
  saveMockDb(db)
  return `${prefix}-${Date.now()}-${db.eventSeq}`
}

export function jsonError(
  status: number,
  code: ApiErrorCode,
  message: string,
  options?: { fieldErrors?: Record<string, string[]>; retryable?: boolean },
): Response {
  return HttpResponse.json(
    {
      code,
      message,
      fieldErrors: options?.fieldErrors,
      retryable: options?.retryable ?? status >= 500,
    },
    { status },
  )
}

export function resolveAuthenticatedUser(request: Request): {
  user: UserProfile
  token: string
} | null {
  const authHeader = request.headers.get('Authorization')
  const token = authHeader?.replace(/^Bearer\s+/i, '').trim()
  if (!token) {
    return null
  }

  const db = getMockDb()
  const session = db.sessions[token]
  if (!session) {
    return null
  }

  if (Date.parse(session.expiresAt) <= Date.now()) {
    delete db.sessions[token]
    saveMockDb(db)
    return null
  }

  const userRecord = db.users.find((u) => u.profile.id === session.userId)
  if (!userRecord) {
    return null
  }

  return { user: userRecord.profile, token }
}

export function resolveCartOwnerKey(request: Request): {
  ownerKey: string
  authenticatedUserId: string | null
} {
  const auth = resolveAuthenticatedUser(request)
  if (auth) {
    return { ownerKey: auth.user.id, authenticatedUserId: auth.user.id }
  }

  const guestId = request.headers.get('X-Guest-Session-Id')?.trim()
  return {
    ownerKey: guestId ? `guest:${guestId}` : 'guest:default',
    authenticatedUserId: null,
  }
}

export function computeDeterministicHash(input: string): string {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export type QuoteBuildResult =
  | { ok: true; quote: CartQuote }
  | { ok: false; status: number; code: ApiErrorCode; message: string }

export function buildQuoteForOwner(
  db: MockDatabaseState,
  ownerKey: string,
  network: BlockchainNetwork,
  couponCode?: string | null,
): QuoteBuildResult {
  const cartItems = db.cartsByOwner[ownerKey] ?? []
  const normalizedCoupon = couponCode?.trim().toUpperCase() || null

  let matchedCoupon = null
  if (normalizedCoupon) {
    matchedCoupon = db.coupons.find((c) => c.code === normalizedCoupon) ?? null
    if (!matchedCoupon) {
      return {
        ok: false,
        status: 422,
        code: 'COUPON_INVALID',
        message: `Cupom "${normalizedCoupon}" inválido ou não encontrado.`,
      }
    }
    if (matchedCoupon.expired) {
      return {
        ok: false,
        status: 422,
        code: 'COUPON_EXPIRED',
        message: `O cupom "${normalizedCoupon}" está expirado.`,
      }
    }
  }

  const quoteItems: QuoteLineItem[] = []
  let subtotalEth = '0.00'
  let hasStockConflict = false
  let hasPriceChange = false

  for (const item of cartItems) {
    const nft = db.nfts.find((n) => n.id === item.nftId)
    const edition = nft?.editions.find((e) => e.id === item.editionId)
    if (!nft || !edition) {
      hasStockConflict = true
      continue
    }

    const lineTotalEth = multiplyEthByQuantity(edition.priceEth, item.quantity)
    subtotalEth = addEth(subtotalEth, lineTotalEth)

    const priceChanged = edition.priceEth !== item.addedUnitPriceEth
    const insufficientStock = edition.availableSupply < item.quantity

    if (priceChanged) hasPriceChange = true
    if (insufficientStock) hasStockConflict = true

    quoteItems.push({
      nftId: nft.id,
      slug: nft.slug,
      tokenId: nft.tokenId,
      title: nft.title,
      imageUrl: nft.imageUrl,
      editionId: edition.id,
      editionLabel: edition.label,
      quantity: item.quantity,
      unitPriceEth: edition.priceEth,
      addedUnitPriceEth: item.addedUnitPriceEth,
      lineTotalEth,
      availableSupply: edition.availableSupply,
      priceChanged,
      insufficientStock,
    })
  }

  let discountEth = '0.00'
  let discountedSubtotalEth = subtotalEth
  if (matchedCoupon && quoteItems.length > 0) {
    const applied = applyDiscountBps(subtotalEth, matchedCoupon.discountBps)
    discountEth = applied.discountEth
    discountedSubtotalEth = applied.discountedSubtotalEth
  }

  const networkFeeEth = quoteItems.length > 0 ? NETWORK_FEE_ETH[network] : '0.00'
  const totalEth = quoteItems.length > 0 ? addEth(discountedSubtotalEth, networkFeeEth) : '0.00'

  const quoteSignaturePayload = JSON.stringify({
    network,
    couponCode: matchedCoupon?.code ?? null,
    items: quoteItems.map((i) => ({
      nftId: i.nftId,
      editionId: i.editionId,
      quantity: i.quantity,
      unitPriceEth: i.unitPriceEth,
      availableSupply: i.availableSupply,
    })),
    totalEth,
  })
  const quoteHash = computeDeterministicHash(quoteSignaturePayload)

  return {
    ok: true,
    quote: {
      quoteId: `qt-${quoteHash}`,
      quotedAt: new Date().toISOString(),
      network,
      items: quoteItems,
      subtotalEth,
      discountEth,
      couponCode: matchedCoupon?.code ?? null,
      couponDescription: matchedCoupon?.description ?? null,
      networkFeeEth,
      totalEth,
      hasStockConflict,
      hasPriceChange,
      quoteHash,
    },
  }
}

export function applyConfirmedOrderStockAndCartDeduction(
  db: MockDatabaseState,
  order: OrderReceipt,
): void {
  for (const purchased of order.itemsSnapshot) {
    const nft = db.nfts.find((n) => n.id === purchased.nftId)
    const edition = nft?.editions.find((e) => e.id === purchased.editionId)
    if (nft && edition) {
      edition.availableSupply = Math.max(0, edition.availableSupply - purchased.quantity)
      nft.version += 1
      nft.updatedAt = new Date().toISOString()
    }
  }

  const userCart = db.cartsByOwner[order.userId] ?? []
  const nextCart = userCart
    .map((cartItem) => {
      const bought = order.itemsSnapshot.find(
        (p) => p.nftId === cartItem.nftId && p.editionId === cartItem.editionId,
      )
      if (!bought) {
        return cartItem
      }
      const remainingQty = cartItem.quantity - bought.quantity
      if (remainingQty <= 0) {
        return null
      }
      return {
        ...cartItem,
        quantity: remainingQty,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)

  db.cartsByOwner[order.userId] = nextCart
}
