import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import test from 'node:test'

import * as plugin from '../index.js'
import { createOwnerGuard } from '../lib/guard.js'
import { createRoutes } from '../lib/routes.js'

const OWNER = { principal: { kind: 'owner' } }

function fixture() {
  const calls = { scan: [], find: [] }
  const item = { id: 'v1', title: 'Clip', kind: 'video', tags: ['calm'], file: null, preview: null }
  const snapshot = {
    installDir: 'C:\\Wallpaper Engine',
    installs: ['C:\\Wallpaper Engine'],
    libraryCount: 1,
    scannedAt: '2026-12-16T00:00:00.000Z',
    count: 1,
    total: 1,
    videos: 1,
    scenes: 0,
    items: [item],
  }
  return {
    calls,
    library: {
      scan(force) {
        calls.scan.push(force)
        return snapshot
      },
      find(id) {
        calls.find.push(id)
        return null
      },
      invalidate() {},
    },
  }
}

async function withRoutes(routes, peer, run) {
  const server = createServer((req, res) => routes(req, res, peer))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    return await run(port)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

function request(port, path, method = 'GET') {
  return new Promise((resolve, reject) => {
    // fetch cannot send HEAD with a body expectation reliably across runtimes;
    // node:http is exact, and we intentionally do not follow redirects here.
    const outgoing = httpRequest({ host: '127.0.0.1', port, path, method }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }))
    })
    outgoing.on('error', reject)
    outgoing.end()
  })
}

test('plugin declares WebServer/Connection dependencies and an authenticated route', () => {
  assert.deepEqual(plugin.inject, ['webServer', 'connection'])
  const registered = []
  const ctx = {
    connection: { requestRejection: () => undefined },
    webServer: { register(route) { registered.push(route); return () => {} } },
    effect(fn) { return fn() },
  }
  plugin.apply(ctx, {})
  assert.equal(registered.length, 1)
  assert.equal(registered[0].kind, 'prefix')
  assert.equal(registered[0].path, '/wallpaper-player')
  assert.equal(registered[0].auth, 'required')
  assert.equal(typeof registered[0].handler, 'function')
})

test('current DSH owner Peer can list the library and is passed through the route', async () => {
  const { library, calls } = fixture()
  const routes = createRoutes(library, { guard: createOwnerGuard({}) })
  await withRoutes(routes, OWNER, async (port) => {
    const response = await request(port, '/wallpaper-player/library')
    assert.equal(response.status, 200)
    assert.equal(JSON.parse(response.body).ok, true)
    assert.deepEqual(calls.scan, [false])
    assert.match(response.headers['content-type'], /^application\/json/)
    assert.equal(response.headers['cache-control'], 'no-store')
  })
})

test('any non-owner Peer is forbidden before routing or filesystem work', async () => {
  for (const peer of [{}, { principal: {} }, { principal: { kind: 'guest' } }]) {
    const { library, calls } = fixture()
    const routes = createRoutes(library, { guard: createOwnerGuard({}) })
    await withRoutes(routes, peer, async (port) => {
      for (const path of ['/', '/library', '/preview/v1', '/media/v1']) {
        const response = await request(port, `/wallpaper-player${path}`)
        assert.equal(response.status, 403, `${JSON.stringify(peer)} ${path}`)
        assert.equal(response.headers['cache-control'], 'no-store')
      }
      const post = await request(port, '/wallpaper-player/library', 'POST')
      assert.equal(post.status, 403)
    })
    assert.deepEqual(calls, { scan: [], find: [] })
  }
  {
    const { library, calls } = fixture()
    const routes = createRoutes(library, { guard: createOwnerGuard({}) })
    await withRoutes(routes, undefined, async (port) => {
      assert.equal((await request(port, '/wallpaper-player/library')).status, 503)
    })
    assert.deepEqual(calls, { scan: [], find: [] })
  }
})

test('legacy DSH requestRejection is called before every route and rejects anonymous callers', async () => {
  for (const refused of [true, 401, 403, { status: 401 }, { statusCode: 403 }, { rejection: 503 }]) {
    const seen = []
    const { library, calls } = fixture()
    const routes = createRoutes(library, {
      guard: createOwnerGuard({ requestRejection(req) { seen.push(req.url); return refused } }),
    })
    await withRoutes(routes, undefined, async (port) => {
      for (const path of ['/', '/library?q=clip', '/preview/v1', '/media/v1']) {
        const response = await request(port, `/wallpaper-player${path}`)
        assert.ok([401, 403, 503].includes(response.status), `${JSON.stringify(refused)} ${path}`)
        assert.equal(response.body.length > 0, true)
      }
    })
    assert.equal(seen.length, 4)
    assert.deepEqual(calls, { scan: [], find: [] })
  }
})

test('legacy DSH requestRejection undefined admits the request', async () => {
  const { library } = fixture()
  const routes = createRoutes(library, { guard: createOwnerGuard({ requestRejection: () => undefined }) })
  await withRoutes(routes, undefined, async (port) => {
    const response = await request(port, '/wallpaper-player/library')
    assert.equal(response.status, 200)
  })
})

test('current Connection.admit fallback requires an owner Peer and fails closed', async () => {
  const owner = { admit: () => ({ peer: OWNER }) }
  {
    const { library } = fixture()
    const routes = createRoutes(library, { guard: createOwnerGuard(owner) })
    await withRoutes(routes, undefined, async (port) => {
      assert.equal((await request(port, '/wallpaper-player/library')).status, 200)
    })
  }
  for (const admission of [{ rejection: 401 }, { rejection: 403 }, { rejection: 503 }, { peer: { principal: { kind: 'guest' } } }, null, {}]) {
    const { library, calls } = fixture()
    const routes = createRoutes(library, { guard: createOwnerGuard({ admit: () => admission }) })
    await withRoutes(routes, undefined, async (port) => {
      const response = await request(port, '/wallpaper-player/library')
      assert.ok([401, 403, 503].includes(response.status), JSON.stringify(admission))
    })
    assert.deepEqual(calls, { scan: [], find: [] })
  }
})

test('missing, broken, or exception-throwing admission fails closed with 503', async () => {
  for (const connection of [undefined, {}, null, { requestRejection() { throw new Error('boom') } }, { admit() { throw new Error('boom') } }]) {
    const { library, calls } = fixture()
    const routes = createRoutes(library, { guard: createOwnerGuard(connection) })
    await withRoutes(routes, undefined, async (port) => {
      const response = await request(port, '/wallpaper-player/library')
      assert.equal(response.status, 503)
    })
    assert.deepEqual(calls, { scan: [], find: [] })
  }
})

test('authorized callers keep the existing HTTP semantics', async () => {
  const { library } = fixture()
  const routes = createRoutes(library, { guard: createOwnerGuard({}) })
  await withRoutes(routes, OWNER, async (port) => {
    const redirect = await request(port, '/wallpaper-player/')
    assert.equal(redirect.status, 302)
    assert.equal(redirect.headers.location, '/wallpaper-player/library')
    const missing = await request(port, '/wallpaper-player/nope')
    assert.equal(missing.status, 404)
    const post = await request(port, '/wallpaper-player/library', 'POST')
    assert.equal(post.status, 405)
    assert.equal(post.headers.allow, 'GET, HEAD')
    const missingPreview = await request(port, '/wallpaper-player/preview/v1', 'HEAD')
    assert.equal(missingPreview.status, 404)
    assert.equal(missingPreview.body, '')
  })
})
