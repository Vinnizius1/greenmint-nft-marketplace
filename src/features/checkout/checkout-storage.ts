import { z } from 'zod'
import { BlockchainNetworkSchema, WalletSimulationOutcomeSchema } from '@/shared/contracts'

const DRAFT_KEY_PREFIX = 'kurio.checkout.draft.v1.'
const IDEMP_KEY_PREFIX = 'kurio.checkout.idemp.v1.'
const PENDING_KEY_PREFIX = 'kurio.checkout.pending.v1.'

const CheckoutDraftSchema = z.object({
  collectorDisplayName: z.string(),
  collectorUsername: z.string(),
  network: BlockchainNetworkSchema,
  profileTitle: z.string().default(''),
  walletId: z.string(),
  secondaryEnsOrWallet: z.string().default(''),
  referralCode: z.string().default(''),
  collectorEmail: z.string(),
  collectorEnsName: z.string().default(''),
  useOtherWallet: z.boolean().default(false),
  collectorNote: z.string().default(''),
  walletSimulation: WalletSimulationOutcomeSchema.default('approve'),
})

export type CheckoutDraft = z.infer<typeof CheckoutDraftSchema>

const StoredIdempSchema = z.object({
  fingerprint: z.string(),
  key: z.string(),
})

function hasSessionStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined'
  } catch {
    return false
  }
}

export function saveCheckoutDraft(userId: string, draft: CheckoutDraft): void {
  if (!userId || !hasSessionStorage()) return
  try {
    window.sessionStorage.setItem(`${DRAFT_KEY_PREFIX}${userId}`, JSON.stringify(draft))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCheckoutDraft(userId: string): CheckoutDraft | null {
  if (!userId || !hasSessionStorage()) return null
  try {
    const raw = window.sessionStorage.getItem(`${DRAFT_KEY_PREFIX}${userId}`)
    if (!raw) return null
    const parsed = CheckoutDraftSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) {
      window.sessionStorage.removeItem(`${DRAFT_KEY_PREFIX}${userId}`)
      return null
    }
    return parsed.data
  } catch {
    return null
  }
}

export function clearCheckoutDraft(userId: string): void {
  if (!userId || !hasSessionStorage()) return
  try {
    window.sessionStorage.removeItem(`${DRAFT_KEY_PREFIX}${userId}`)
  } catch {
    // Ignore
  }
}

export function buildOrderFingerprint(params: {
  userId: string
  walletId: string
  network: string
  couponCode: string | null
  purchasedItems: Array<{ nftId: string; editionId: string; quantity: number }>
}): string {
  const sortedItems = [...params.purchasedItems].sort((a, b) =>
    `${a.nftId}:${a.editionId}`.localeCompare(`${b.nftId}:${b.editionId}`),
  )
  return JSON.stringify({
    userId: params.userId,
    walletId: params.walletId,
    network: params.network,
    couponCode: params.couponCode,
    purchasedItems: sortedItems,
  })
}

export function getOrCreateIdempotencyKey(userId: string, fingerprint: string): string {
  const generated = `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  if (!userId || !hasSessionStorage()) return generated

  const storageKey = `${IDEMP_KEY_PREFIX}${userId}`
  try {
    const raw = window.sessionStorage.getItem(storageKey)
    if (raw) {
      const parsed = StoredIdempSchema.safeParse(JSON.parse(raw))
      if (parsed.success && parsed.data.fingerprint === fingerprint) {
        return parsed.data.key
      }
    }
    window.sessionStorage.setItem(storageKey, JSON.stringify({ fingerprint, key: generated }))
  } catch {
    // Ignore storage errors
  }
  return generated
}

export function resetIdempotencyKey(userId: string): void {
  if (!userId || !hasSessionStorage()) return
  try {
    window.sessionStorage.removeItem(`${IDEMP_KEY_PREFIX}${userId}`)
  } catch {
    // Ignore
  }
}

export function saveActivePendingOrderId(userId: string, orderId: string): void {
  if (!userId || !hasSessionStorage()) return
  try {
    window.sessionStorage.setItem(`${PENDING_KEY_PREFIX}${userId}`, orderId)
  } catch {
    // Ignore
  }
}

export function loadActivePendingOrderId(userId: string): string | null {
  if (!userId || !hasSessionStorage()) return null
  try {
    return window.sessionStorage.getItem(`${PENDING_KEY_PREFIX}${userId}`)
  } catch {
    return null
  }
}

export function clearActivePendingOrderId(userId: string): void {
  if (!userId || !hasSessionStorage()) return
  try {
    window.sessionStorage.removeItem(`${PENDING_KEY_PREFIX}${userId}`)
  } catch {
    // Ignore
  }
}

export function clearAllCheckoutStorageForUser(userId: string): void {
  clearCheckoutDraft(userId)
  resetIdempotencyKey(userId)
  clearActivePendingOrderId(userId)
}
