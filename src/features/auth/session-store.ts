import { useSyncExternalStore } from 'react'
import { SessionResponseSchema, type SessionResponse, type UserProfile } from '@/shared/contracts'

const SESSION_STORAGE_KEY = 'kurio.auth.session.v1'

type Listener = () => void

function readStoredSession(): SessionResponse | null {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return null
  }
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY)
    if (!raw) return null
    const parsed = SessionResponseSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY)
      return null
    }
    return parsed.data
  } catch {
    return null
  }
}

function writeStoredSession(session: SessionResponse | null): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return
  }
  try {
    if (session) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session))
    } else {
      window.localStorage.removeItem(SESSION_STORAGE_KEY)
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

class SessionStore {
  private current: SessionResponse | null = readStoredSession()
  private readonly listeners = new Set<Listener>()

  public getSnapshot = (): SessionResponse | null => this.current

  public subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  public setSession(session: SessionResponse): void {
    this.current = session
    writeStoredSession(session)
    this.emit()
  }

  public updateUser(user: UserProfile): void {
    if (!this.current) return
    const next: SessionResponse = {
      ...this.current,
      user,
    }
    this.current = next
    writeStoredSession(next)
    this.emit()
  }

  public clearSession(): void {
    this.current = null
    writeStoredSession(null)
    this.emit()
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }
}

export const sessionStore = new SessionStore()

export function useSession(): SessionResponse | null {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.getSnapshot, () => null)
}

export function useCurrentUser(): UserProfile | null {
  return useSession()?.user ?? null
}

/**
 * Sanitizes internal redirect targets to prevent open redirects or login loops.
 */
export function sanitizeRedirectPath(raw?: string | null): string {
  if (!raw) return '/'
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/'
  }
  if (trimmed.startsWith('/login') || trimmed.startsWith('/register')) {
    return '/'
  }
  return trimmed
}
