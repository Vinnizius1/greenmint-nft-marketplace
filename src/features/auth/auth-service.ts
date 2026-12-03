import type { QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { cartPreferencesStore } from '@/features/cart/cart-preferences-store'
import { clearAllCheckoutStorageForUser } from '@/features/checkout/checkout-storage'
import {
  configureHttpAuthHooks,
  httpClient,
  setGuestSessionId,
} from '@/shared/api/http-client'
import { clearPrivateSessionCache } from '@/shared/api/query-client'
import { queryKeys } from '@/shared/api/query-keys'
import { realtimeSocket } from '@/shared/api/socket-client'
import {
  SessionResponseSchema,
  type LoginRequest,
  type RegisterRequest,
  type SessionResponse,
} from '@/shared/contracts'
import { sanitizeRedirectPath, sessionStore } from './session-store'

type SessionExpiredNavigator = (targetRedirect: string) => void

let onSessionExpiredNavigate: SessionExpiredNavigator | null = null
let expiryInFlight = false

export function registerSessionExpiredNavigator(handler: SessionExpiredNavigator): void {
  onSessionExpiredNavigate = handler
}

function rotateGuestSession(): void {
  const nextGuestId = `gst-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  setGuestSessionId(nextGuestId)
}

export function handleUnexpectedSessionExpiry(queryClient: QueryClient): void {
  if (expiryInFlight) {
    return
  }
  const hadSession = Boolean(sessionStore.getSnapshot())
  if (!hadSession) {
    return
  }

  expiryInFlight = true
  try {
    realtimeSocket.disconnect()
    sessionStore.clearSession()
    clearPrivateSessionCache(queryClient)
    realtimeSocket.syncSession({ userId: null, token: null, queryClient })

    toast.error('Sua sessão expirou. Faça login novamente para continuar.')

    const currentPath =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}${window.location.hash}`
        : '/'
    const safeRedirect = sanitizeRedirectPath(currentPath)
    onSessionExpiredNavigate?.(safeRedirect)
  } finally {
    setTimeout(() => {
      expiryInFlight = false
    }, 300)
  }
}

export async function bootstrapAuthSession(queryClient: QueryClient): Promise<void> {
  configureHttpAuthHooks({
    getToken: () => sessionStore.getSnapshot()?.accessToken ?? null,
    onUnauthorized: () => {
      handleUnexpectedSessionExpiry(queryClient)
    },
  })

  const stored = sessionStore.getSnapshot()
  if (!stored) {
    realtimeSocket.syncSession({ userId: null, token: null, queryClient })
    return
  }

  try {
    const response = await httpClient.get<SessionResponse>('/auth/session')
    const validated = SessionResponseSchema.parse(response.data)
    sessionStore.setSession(validated)
    realtimeSocket.syncSession({
      userId: validated.user.id,
      token: validated.accessToken,
      queryClient,
    })
  } catch {
    sessionStore.clearSession()
    clearPrivateSessionCache(queryClient)
    realtimeSocket.syncSession({ userId: null, token: null, queryClient })
  }
}

async function finalizeAuthenticatedTransition(
  session: SessionResponse,
  previousUserId: string | null,
  queryClient: QueryClient,
): Promise<SessionResponse> {
  if (previousUserId && previousUserId !== session.user.id) {
    realtimeSocket.disconnect()
    clearPrivateSessionCache(queryClient)
    cartPreferencesStore.clear()
    clearAllCheckoutStorageForUser(previousUserId)
  }

  sessionStore.setSession(session)

  // Merge guest cart items (Axios sends both Authorization and X-Guest-Session-Id)
  await httpClient.post('/cart/merge', {}).catch(() => undefined)

  realtimeSocket.syncSession({
    userId: session.user.id,
    token: session.accessToken,
    queryClient,
  })

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['cart'] }),
    queryClient.invalidateQueries({ queryKey: ['cart-quote'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.favorites.byUser(session.user.id) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.wallets.byUser(session.user.id) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.profile.byUser(session.user.id) }),
  ])

  return session
}

export async function performLogin(
  credentials: LoginRequest,
  queryClient: QueryClient,
): Promise<SessionResponse> {
  const previousUserId = sessionStore.getSnapshot()?.user.id ?? null
  const response = await httpClient.post<SessionResponse>('/auth/login', credentials)
  const validated = SessionResponseSchema.parse(response.data)
  return finalizeAuthenticatedTransition(validated, previousUserId, queryClient)
}

export async function performRegister(
  payload: RegisterRequest,
  queryClient: QueryClient,
): Promise<SessionResponse> {
  const previousUserId = sessionStore.getSnapshot()?.user.id ?? null
  const response = await httpClient.post<SessionResponse>('/auth/register', payload)
  const validated = SessionResponseSchema.parse(response.data)
  return finalizeAuthenticatedTransition(validated, previousUserId, queryClient)
}

export async function performLogout(queryClient: QueryClient): Promise<void> {
  const previousUserId = sessionStore.getSnapshot()?.user.id ?? null
  await httpClient.post('/auth/logout').catch(() => undefined)
  realtimeSocket.disconnect()
  sessionStore.clearSession()
  clearPrivateSessionCache(queryClient)
  cartPreferencesStore.clear()
  if (previousUserId) {
    clearAllCheckoutStorageForUser(previousUserId)
  }
  rotateGuestSession()
  realtimeSocket.syncSession({ userId: null, token: null, queryClient })
  void queryClient.invalidateQueries({ queryKey: ['cart'] })
}
