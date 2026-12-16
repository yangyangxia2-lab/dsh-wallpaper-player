/**
 * Private loopback listener for seekable media.
 *
 * The DSH desktop Fetch bridge proxies dsh-app:// requests and drops
 * Content-Length, so Chromium reports a video as non-seekable even when the
 * underlying route supports Range. This listener binds only to 127.0.0.1 on an
 * OS-assigned port and uses a random 256-bit path secret. The secret is only
 * returned through the owner-authenticated library route.
 */

import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

/**
 * @param {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, id: string) => void | Promise<void>} handleMedia
 */
export function startLocalMediaServer(handleMedia) {
  const token = randomBytes(24).toString('base64url')
  const mediaPrefix = `/${token}/media/`
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      try {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1')
        if (!url.pathname.startsWith(mediaPrefix)) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
          res.end('Not found')
          return
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
          res.end('Method not allowed')
          return
        }
        let id
        try {
          id = decodeURIComponent(url.pathname.slice(mediaPrefix.length))
        } catch {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
          res.end('Bad request')
          return
        }
        if (id === '') {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
          res.end('Not found')
          return
        }
        Promise.resolve(handleMedia(req, res, id)).catch((error) => {
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
            res.end('Internal server error')
          } else {
            res.destroy(error instanceof Error ? error : undefined)
          }
        })
      } catch {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end('Internal server error')
      }
    })
    server.on('clientError', (_error, socket) => {
      try {
        socket.destroy()
      } catch {
        // The socket may already be gone.
      }
    })
    const onError = (error) => {
      server.removeListener('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.removeListener('error', onError)
      const address = server.address()
      if (address === null || typeof address === 'string') {
        server.close()
        reject(new Error('loopback media server has no TCP port'))
        return
      }
      const close = () => {
        try {
          server.close()
          server.closeAllConnections?.()
        } catch {
          // Idempotent cleanup.
        }
      }
      resolve({ server, token, port: address.port, base: `http://127.0.0.1:${address.port}/${token}/`, close })
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(0, '127.0.0.1')
  })
}
