import { HttpResponse } from 'msw'
import type { MockScenarioState } from '@/shared/contracts'
import { getMockDb, saveMockDb } from './db'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export interface NetworkScenarioOptions {
  requireAuth?: boolean
  searchQuery?: string
  skipForceError?: boolean
}

/**
 * Simulates latency, jitter, out-of-order search timing, forced HTTP errors, and session expiration
 * strictly at the MSW network boundary.
 */
export async function applyNetworkScenario(
  request: Request,
  options: NetworkScenarioOptions = {},
): Promise<{ errorResponse: Response | null }> {
  const db = getMockDb()
  const scenario: MockScenarioState = db.scenario

  let delay = scenario.latencyMs
  if (scenario.jitterMs > 0) {
    delay += Math.floor(Math.random() * (scenario.jitterMs + 1))
  }

  // Deterministic out-of-order simulation: shorter partial queries take longer than refined queries
  if (scenario.outOfOrderSearch && typeof options.searchQuery === 'string') {
    const trimmedLen = options.searchQuery.trim().length
    if (trimmedLen > 0 && trimmedLen <= 2) {
      delay += 500
    } else if (trimmedLen >= 3) {
      delay += 30
    }
  }

  if (delay > 0) {
    await sleep(delay)
  }

  if (!options.skipForceError && scenario.forceNextErrorStatus !== null) {
    const forcedStatus = scenario.forceNextErrorStatus
    const remaining = (scenario.forceNextErrorCount ?? 1) - 1
    if (remaining <= 0) {
      db.scenario.forceNextErrorStatus = null
      db.scenario.forceNextErrorCount = 1
    } else {
      db.scenario.forceNextErrorCount = remaining
    }
    saveMockDb(db)

    return {
      errorResponse: HttpResponse.json(
        {
          code: forcedStatus === 503 ? 'SERVICE_UNAVAILABLE' : 'INTERNAL_ERROR',
          message:
            forcedStatus === 503
              ? 'Serviço temporariamente indisponível. Tente novamente em instantes.'
              : 'Erro interno simulado ao processar sua solicitação.',
          retryable: true,
        },
        { status: forcedStatus },
      ),
    }
  }

  if (options.requireAuth && scenario.expireNextAuthRequest) {
    db.scenario.expireNextAuthRequest = false
    const authHeader = request.headers.get('Authorization')
    const token = authHeader?.replace(/^Bearer\s+/i, '').trim()
    if (token && db.sessions[token]) {
      delete db.sessions[token]
    }
    saveMockDb(db)

    return {
      errorResponse: HttpResponse.json(
        {
          code: 'UNAUTHORIZED',
          message: 'Sua sessão expirou. Faça login novamente para continuar.',
          retryable: false,
        },
        { status: 401 },
      ),
    }
  }

  return { errorResponse: null }
}
