import { redirect } from '@tanstack/react-router'
import type { SessionResponse } from '@/shared/contracts'
import { sanitizeRedirectPath, sessionStore } from './session-store'

export function requireAuthenticatedSession(locationHref: string): { session: SessionResponse } {
  const session = sessionStore.getSnapshot()
  if (!session) {
    throw redirect({
      to: '/login',
      search: {
        redirect: sanitizeRedirectPath(locationHref),
        reason: undefined,
      },
    })
  }
  return { session }
}
