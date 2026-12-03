import { toSocketIo } from '@mswjs/socket.io-binding'
import { ws } from 'msw'
import { resumePendingSettlements } from './handlers/orders.handlers'

type SocketIoClientChannel = ReturnType<typeof toSocketIo>['client']

// MSW WebSocketHandler strips leading `/socket.io/` before matching while upgradeHandler keeps it,
// so this pattern matches Socket.IO across Node, dev localhost, and production origins.
const socketIoEndpoint = ws.link(/^wss?:\/\/[^/]+(?:\/socket\.io)?\/?$/)

const activeClients = new Set<SocketIoClientChannel>()
const activeClientSockets = new Set<{ close: (code?: number, reason?: string) => void }>()

export function broadcastRealtimeEvent<TPayload>(eventName: string, payload: TPayload): void {
  for (const client of activeClients) {
    client.emit(eventName, payload)
  }
}

export function disconnectAllSocketClients(): number {
  const sockets = Array.from(activeClientSockets)
  for (const socket of sockets) {
    socket.close(1012, 'Simulated WS drop')
  }
  return sockets.length
}

export function getActiveSocketClientCount(): number {
  return activeClients.size
}

export function clearActiveSocketClients(): void {
  activeClients.clear()
  activeClientSockets.clear()
}

export const wsHandlers = [
  socketIoEndpoint.addEventListener('connection', (connection) => {
    const pathname = new URL(connection.client.url).pathname
    if (!pathname.startsWith('/socket.io')) {
      // Allow unrelated WebSockets (such as Vite HMR in dev) to pass through untouched.
      connection.server.connect()
      return
    }

    const { client } = toSocketIo(connection)
    activeClients.add(client)
    activeClientSockets.add(connection.client)
    resumePendingSettlements()

    // Keep Engine.IO v4 heartbeat alive during long browser sessions
    connection.client.addEventListener('message', (event) => {
      if (event.data === '2') {
        connection.client.send('3')
      }
    })

    client.on('ping:client', (_event, payload: unknown) => {
      client.emit('pong:server', {
        received: payload,
        timestamp: new Date().toISOString(),
      })
    })

    connection.client.addEventListener('close', () => {
      activeClients.delete(client)
      activeClientSockets.delete(connection.client)
    })
  }),
]
