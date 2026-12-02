import axios from 'axios'
import { env } from '@/shared/config/env'

type TokenReader = () => string | null
type UnauthorizedHandler = () => void

let readSessionToken: TokenReader = () => null
let onUnauthorizedResponse: UnauthorizedHandler | null = null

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
      onUnauthorizedResponse?.()
    }
    return Promise.reject(error)
  },
)
