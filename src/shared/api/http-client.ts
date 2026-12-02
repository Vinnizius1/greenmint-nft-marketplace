import axios from 'axios'
import { env } from '@/shared/config/env'

const GUEST_SESSION_STORAGE_KEY = 'kurio.guest.session.v1'

type TokenReader = () => string | null
type UnauthorizedHandler = () => void

let readSessionToken: TokenReader = () => null
let onUnauthorizedResponse: UnauthorizedHandler | null = null
let fallbackGuestSessionId = 'guest-session-local'

export function getOrCreateGuestSessionId(): string {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      const existing = window.localStorage.getItem(GUEST_SESSION_STORAGE_KEY)
      if (existing) {
        return existing
      }
      const created = `gst-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      window.localStorage.setItem(GUEST_SESSION_STORAGE_KEY, created)
      return created
    }
  } catch {
    // Fallback to in-memory ID if localStorage is unavailable
  }
  return fallbackGuestSessionId
}

export function setGuestSessionId(id: string): void {
  fallbackGuestSessionId = id
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(GUEST_SESSION_STORAGE_KEY, id)
    }
  } catch {
    // Ignore storage errors
  }
}

export function configureHttpAuthHooks(options: {
  getToken: TokenReader
  onUnauthorized?: UnauthorizedHandler
}): void {
  readSessionToken = options.getToken
  onUnauthorizedResponse = options.onUnauthorized ?? null
}

export const httpClient = axios.create({
  baseURL: env.apiBaseUrl,
  adapter: 'fetch',
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
})

httpClient.interceptors.request.use((config) => {
  config.headers['X-Guest-Session-Id'] = getOrCreateGuestSessionId()
  const token = readSessionToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

httpClient.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const requestUrl = String(error.config?.url ?? '')
      const isAuthMutation =
        requestUrl.endsWith('/auth/login') ||
        requestUrl.endsWith('/auth/register') ||
        requestUrl.endsWith('/auth/logout')
      if (readSessionToken() && !isAuthMutation) {
        onUnauthorizedResponse?.()
      }
    }
    return Promise.reject(error)
  },
)
