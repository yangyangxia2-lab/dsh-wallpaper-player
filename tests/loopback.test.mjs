import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { startLocalMediaServer } from '../lib/loopback.js'
import { streamFile } from '../lib/routes.js'

const PAYLOAD = Buffer.from(Array.from({ length: 4096 }, (_, index) => index % 251))

function request(url, method = 'GET', headers = {}) {
  const target = new URL(url)
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      { hostname: target.hostname, port: target.port, path: `${target.pathname}${target.search}`, method, headers },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
      },
    )
    outgoing.on('error', reject)
    outgoing.end()
  })
}

test('loopback media stream preserves Range semantics needed by a seekable video', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'wallpaper-player-'))
  const file = path.join(dir, 'clip.mp4')
  writeFileSync(file, PAYLOAD)
  const started = await startLocalMediaServer((req, res, id) => {
    if (id !== 'clip') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not found')
      return
    }
    streamFile(req, res, file, { 'Content-Type': 'video/mp4', 'Cache-Control': 'private, max-age=3600' })
  })
  try {
    assert.match(started.base, /^http:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]+\/$/)
    assert.match(started.base, new RegExp(`^http://127\\.0\\.0\\.1:${started.port}/`))
    const url = `${started.base}media/clip`

    const full = await request(url)
    assert.equal(full.status, 200)
    assert.equal(full.headers['content-length'], String(PAYLOAD.length))
    assert.equal(full.headers['accept-ranges'], 'bytes')
    assert.equal(full.headers['content-type'], 'video/mp4')
    assert.equal(full.headers['cache-control'], 'private, max-age=3600')
    assert.deepEqual(full.body, PAYLOAD)

    const partial = await request(url, 'GET', { Range: 'bytes=100-199' })
    assert.equal(partial.status, 206)
    assert.equal(partial.headers['content-range'], 'bytes 100-199/4096')
    assert.equal(partial.headers['content-length'], '100')
    assert.equal(partial.headers['accept-ranges'], 'bytes')
    assert.deepEqual(partial.body, PAYLOAD.subarray(100, 200))

    const suffix = await request(url, 'GET', { Range: 'bytes=-50' })
    assert.equal(suffix.status, 206)
    assert.equal(suffix.headers['content-range'], 'bytes 4046-4095/4096')
    assert.equal(suffix.headers['content-length'], '50')
    assert.deepEqual(suffix.body, PAYLOAD.subarray(4046))

    const head = await request(url, 'HEAD', { Range: 'bytes=10-19' })
    assert.equal(head.status, 206)
    assert.equal(head.headers['content-length'], '10')
    assert.equal(head.body.length, 0)

    const unsatisfiable = await request(url, 'GET', { Range: 'bytes=99999-' })
    assert.equal(unsatisfiable.status, 416)
    assert.equal(unsatisfiable.headers['content-range'], 'bytes */4096')
    assert.equal(unsatisfiable.headers['content-length'], '0')
    assert.equal(unsatisfiable.body.length, 0)

    const unknownId = await request(`${started.base}media/missing`)
    assert.equal(unknownId.status, 404)

    const wrongSecret = await request(`http://127.0.0.1:${started.port}/wrong/media/clip`)
    assert.equal(wrongSecret.status, 404)

    const post = await request(url, 'POST')
    assert.equal(post.status, 405)
    assert.equal(post.headers.allow, 'GET, HEAD')
  } finally {
    started.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('loopback URL keeps the catalog out of DSH route mutations and encodes ids', async () => {
  const { createOwnerGuard } = await import('../lib/guard.js')
  const { createRoutes } = await import('../lib/routes.js')
  const { createServer } = await import('node:http')
  const items = [
    { id: 'video/id', title: 'Clip', kind: 'video', playable: true, mediaUrl: '/wallpaper-player/media/video/id' },
    { id: 'scene1', title: 'Scene', kind: 'scene', playable: false, mediaUrl: null },
  ]
  const snapshot = { count: items.length, total: items.length, videos: 1, scenes: 1, items }
  const library = { scan: () => snapshot, find: () => null, invalidate() {} }
  let base = 'http://127.0.0.1:43210/secret/'
  const routes = createRoutes(library, { guard: createOwnerGuard({}), mediaUrlBase: () => base })
  const server = createServer((req, res) => routes(req, res, { principal: { kind: 'owner' } }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const { port } = server.address()
    const first = await request(`http://127.0.0.1:${port}/wallpaper-player/library`)
    assert.equal(first.status, 200)
    const body = JSON.parse(first.body.toString('utf8'))
    assert.equal(body.items[0].mediaUrl, `${base}media/video%2Fid`)
    assert.equal(body.items[1].mediaUrl, null)
    // The cached catalog is not mutated; the URL decoration is per response.
    assert.equal(items[0].mediaUrl, '/wallpaper-player/media/video/id')

    base = null
    const fallback = await request(`http://127.0.0.1:${port}/wallpaper-player/library`)
    assert.equal(fallback.status, 200)
    assert.equal(JSON.parse(fallback.body.toString('utf8')).items[0].mediaUrl, '/wallpaper-player/media/video/id')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
