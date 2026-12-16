/**
 * Owner-only HTTP guard for dsh-wallpaper-player.
 *
 * Current DSH rejects unauthenticated requests before a handler runs when the
 * route declares `auth: 'required'`, and passes the admitted Peer as the third
 * handler argument. This guard adds the plugin-level owner check and keeps a
 * compatibility path for older DSH releases whose Connection service exposed
 * `requestRejection`.
 */

const REJECTION_TEXT = {
  401: 'Authentication required',
  403: 'Forbidden',
  503: 'Authentication unavailable',
}

function allowedStatus(value) {
  return value === 401 || value === 403 || value === 503
}

function normalizeLegacyRejection(value) {
  if (typeof value === 'number') return allowedStatus(value) ? value : 403
  if (value && typeof value === 'object') {
    if (allowedStatus(value.rejection)) return value.rejection
    if (allowedStatus(value.status)) return value.status
    if (allowedStatus(value.statusCode)) return value.statusCode
  }
  return 403
}

/**
 * @param {unknown} connection ctx.connection
 * @returns {(req: import('node:http').IncomingMessage, peer?: unknown) => { status: 401 | 403 | 503, message: string } | undefined}
 */
export function createOwnerGuard(connection) {
  return function guard(req, peer) {
    // Current WebServer: auth: 'required' has already admitted a live Peer.
    if (peer !== undefined && peer !== null) {
      const kind = typeof peer === 'object' ? peer.principal?.kind : undefined
      if (kind === 'owner') return undefined
      return { status: 403, message: REJECTION_TEXT[403] }
    }

    if (connection && typeof connection === 'object') {
      // Older DSH: Connection owned HTTP credential verification directly.
      if (typeof connection.requestRejection === 'function') {
        try {
          const refused = connection.requestRejection(req)
          if (refused === undefined || refused === null || refused === false) return undefined
          const status = normalizeLegacyRejection(refused)
          return { status, message: REJECTION_TEXT[status] }
        } catch {
          return { status: 503, message: REJECTION_TEXT[503] }
        }
      }

      // Current Connection API, used as a fail-closed fallback if a carrier
      // invokes the handler without supplying the admitted Peer.
      if (typeof connection.admit === 'function') {
        try {
          const admission = connection.admit(req)
          if (!admission || typeof admission !== 'object') {
            return { status: 503, message: REJECTION_TEXT[503] }
          }
          if (admission.peer?.principal?.kind === 'owner') return undefined
          if (admission.peer !== undefined) return { status: 403, message: REJECTION_TEXT[403] }
          const status = allowedStatus(admission.rejection) ? admission.rejection : 503
          return { status, message: REJECTION_TEXT[status] }
        } catch {
          return { status: 503, message: REJECTION_TEXT[503] }
        }
      }
    }

    // No usable admission source: never expose the library or media.
    return { status: 503, message: REJECTION_TEXT[503] }
  }
}
