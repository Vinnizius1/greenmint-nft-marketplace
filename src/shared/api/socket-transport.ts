import { WebSocket as BaseWebSocketTransport } from 'socket.io-client'

/**
 * Resolves `globalThis.WebSocket` lazily at connection time rather than module-import time.
 * Guarantees MSW's WebSocket interceptor (`worker.start()` in browser/Vercel and `server.listen()`
 * in Vitest) always intercepts Socket.IO frames regardless of ESM import order.
 */
export class RuntimeWebSocketTransport extends BaseWebSocketTransport {
  override createSocket(
    uri: string,
    protocols?: string | string[],
    _opts?: Record<string, unknown>,
  ): WebSocket {
    const Ctor = globalThis.WebSocket
    return protocols ? new Ctor(uri, protocols) : new Ctor(uri)
  }
}
