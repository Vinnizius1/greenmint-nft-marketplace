import { useSyncExternalStore } from 'react'
import { z } from 'zod'
import { BlockchainNetworkSchema, type BlockchainNetwork } from '@/shared/contracts'

const CART_PREFS_STORAGE_KEY = 'kurio.cart.prefs.v1'

const CartPreferencesSchema = z.object({
  couponCode: z.string().nullable().default(null),
  network: BlockchainNetworkSchema.default('ethereum'),
})

export type CartPreferences = z.infer<typeof CartPreferencesSchema>

const DEFAULT_PREFERENCES: CartPreferences = {
  couponCode: null,
  network: 'ethereum',
}

type Listener = () => void

function readStoredPreferences(): CartPreferences {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') {
    return DEFAULT_PREFERENCES
  }
  try {
    const raw = window.sessionStorage.getItem(CART_PREFS_STORAGE_KEY)
    if (!raw) return DEFAULT_PREFERENCES
    const parsed = CartPreferencesSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) {
      window.sessionStorage.removeItem(CART_PREFS_STORAGE_KEY)
      return DEFAULT_PREFERENCES
    }
    return parsed.data
  } catch {
    return DEFAULT_PREFERENCES
  }
}

function writeStoredPreferences(prefs: CartPreferences): void {
  if (typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') {
    return
  }
  try {
    window.sessionStorage.setItem(CART_PREFS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Ignore storage errors in restricted environments
  }
}

class CartPreferencesStore {
  private current: CartPreferences = readStoredPreferences()
  private readonly listeners = new Set<Listener>()

  public getSnapshot = (): CartPreferences => this.current

  public subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  public setCouponCode(couponCode: string | null): void {
    const normalized = couponCode?.trim().toUpperCase() || null
    if (this.current.couponCode === normalized) return
    this.current = { ...this.current, couponCode: normalized }
    writeStoredPreferences(this.current)
    this.emit()
  }

  public setNetwork(network: BlockchainNetwork): void {
    if (this.current.network === network) return
    this.current = { ...this.current, network }
    writeStoredPreferences(this.current)
    this.emit()
  }

  public clear(): void {
    this.current = DEFAULT_PREFERENCES
    writeStoredPreferences(DEFAULT_PREFERENCES)
    this.emit()
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }
}

export const cartPreferencesStore = new CartPreferencesStore()

export function useCartPreferences(): CartPreferences {
  return useSyncExternalStore(
    cartPreferencesStore.subscribe,
    cartPreferencesStore.getSnapshot,
    () => DEFAULT_PREFERENCES,
  )
}
