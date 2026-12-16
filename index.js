/**
 * dsh-wallpaper-player — host half.
 *
 * Serves the local Wallpaper Engine library over the DSH web server. The
 * client half (client.js) renders the player page under Settings → 壁纸播放器.
 */

import { createLibrary } from './lib/library.js'
import { createOwnerGuard } from './lib/guard.js'
import { startLocalMediaServer } from './lib/loopback.js'
import { createRoutes, streamFile } from './lib/routes.js'

export const name = 'wallpaper-player'

export const inject = ['webServer', 'connection']

export function apply(ctx, config) {
  const library = createLibrary(config)
  let disposed = false
  let localMedia = null
  let mediaReady = null

  // Start lazily on the first owner-authenticated library request so merely
  // loading the host module never opens a listening port.
  const ensureLocalMedia = () => {
    if (disposed) return Promise.resolve(null)
    if (mediaReady !== null) return mediaReady
    mediaReady = startLocalMediaServer((req, res, id) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end('Method not allowed')
        return
      }
      const entry = library.find(id)
      if (entry === null || entry === undefined || typeof entry.file !== 'string' || entry.file === '') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end('Not found')
        return
      }
      streamFile(req, res, entry.file, {
        'Content-Type': entry.mediaType ?? 'application/octet-stream',
        'Cache-Control': 'private, max-age=3600',
      })
    })
      .then((started) => {
        if (disposed) {
          started.close()
          return null
        }
        localMedia = started
        try {
          ctx.logger?.info?.(`[wallpaper-player] seekable local media stream ready on 127.0.0.1:${started.port}`)
        } catch {
          // Logging must never break playback.
        }
        return started.base
      })
      .catch((error) => {
        try {
          ctx.logger?.warn?.(`[wallpaper-player] local media stream unavailable: ${error?.message ?? error}`)
        } catch {
          // Logging must never break playback.
        }
        return null
      })
    return mediaReady
  }

  const routes = createRoutes(library, {
    guard: createOwnerGuard(ctx.connection),
    mediaUrlBase: ensureLocalMedia,
  })

  ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'prefix',
      path: '/wallpaper-player',
      auth: 'required',
      handler: routes,
    })
    return () => {
      disposed = true
      if (typeof dispose === 'function') dispose()
      if (localMedia !== null) {
        localMedia.close()
        localMedia = null
      }
    }
  }, 'wallpaper-player: http routes')
}
