import { setupServer } from 'msw/node'
import { io, type Socket } from 'socket.io-client'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { httpClient } from '@/shared/api/http-client'
import { RuntimeWebSocketTransport } from '@/shared/api/socket-transport'
import { handlers } from '../handlers'
import { broadcastRealtimeEvent, clearActiveSocketClients } from '../ws-hub'

const server = setupServer(...handlers)

describe('MSW HTTP + Socket.IO binding smoke test', () => {
  let socket: Socket | null = null

  beforeAll(() => {
    server.listen({ onUnhandledRequest: 'error' })
  })

  afterEach(() => {
    if (socket) {
      socket.disconnect()
      socket = null
    }
    clearActiveSocketClients()
    server.resetHandlers()
  })

  afterAll(() => {
    server.close()
  })

  it('intercepts Axios REST requests through MSW', async () => {
    const response = await httpClient.get<{ status: string; mocked: boolean }>(
      'http://localhost:3000/api/v1/health',
    )

    expect(response.status).toBe(200)
    expect(response.data.status).toBe('ok')
    expect(response.data.mocked).toBe(true)
  })

  it('delivers decoded Socket.IO events over MSW ws.link + @mswjs/socket.io-binding', async () => {
    socket = io('http://localhost:3000', {
      path: '/socket.io',
      transports: [RuntimeWebSocketTransport as unknown as string],
      reconnection: false,
    })

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Socket.IO connect timeout')), 4000)
      socket?.once('connect', () => {
        clearTimeout(timer)
        resolve()
      })
      socket?.once('connect_error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
    })

    const receivedPromise = new Promise<{ eventId: string; entityId: string; version: number }>(
      (resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Socket.IO event timeout')), 4000)
        socket?.once(
          'nft.updated',
          (payload: { eventId: string; entityId: string; version: number }) => {
            clearTimeout(timer)
            resolve(payload)
          },
        )
      },
    )

    broadcastRealtimeEvent('nft.updated', {
      eventId: 'evt-smoke-1',
      entityId: 'nft-jungle-01',
      version: 2,
    })

    const received = await receivedPromise
    expect(received).toEqual({
      eventId: 'evt-smoke-1',
      entityId: 'nft-jungle-01',
      version: 2,
    })
  })
})
