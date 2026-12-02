import axios from 'axios'
import { z } from 'zod'

export const ApiErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'OUT_OF_STOCK',
  'QUOTE_STALE',
  'COUPON_INVALID',
  'COUPON_EXPIRED',
  'WALLET_REJECTED',
  'WALLET_DISCONNECTED',
  'IDEMPOTENCY_CONFLICT',
  'INTERNAL_ERROR',
  'SERVICE_UNAVAILABLE',
])

export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>

export const ApiErrorEnvelopeSchema = z.object({
  code: ApiErrorCodeSchema,
  message: z.string(),
  fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
  retryable: z.boolean().default(false),
})

export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>

export interface ParsedApiError {
  status: number | null
  code: ApiErrorCode | 'NETWORK_ERROR' | 'CANCELED'
  message: string
  fieldErrors?: Record<string, string[]>
  retryable: boolean
}

export function parseApiError(error: unknown): ParsedApiError {
  if (axios.isCancel(error)) {
    return {
      status: null,
      code: 'CANCELED',
      message: 'Requisição cancelada.',
      retryable: false,
    }
  }

  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? null
    const parsed = ApiErrorEnvelopeSchema.safeParse(error.response?.data)
    if (parsed.success) {
      return {
        status,
        code: parsed.data.code,
        message: parsed.data.message,
        fieldErrors: parsed.data.fieldErrors,
        retryable: parsed.data.retryable,
      }
    }

    return {
      status,
      code: status === null ? 'NETWORK_ERROR' : 'INTERNAL_ERROR',
      message:
        status === null
          ? 'Falha de conexão com a rede. Tente novamente.'
          : error.message || 'Erro inesperado ao processar requisição.',
      retryable: status === null || status >= 500,
    }
  }

  if (error instanceof Error) {
    return {
      status: null,
      code: 'INTERNAL_ERROR',
      message: error.message,
      retryable: false,
    }
  }

  return {
    status: null,
    code: 'INTERNAL_ERROR',
    message: 'Erro inesperado.',
    retryable: false,
  }
}
