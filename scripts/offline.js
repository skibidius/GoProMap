// Each release contains only files shipped with the editor. No user media,
// coordinates, requests to tile servers or project data enter these caches.
const scope = self.registration.scope
const prefix = 'GoProMap-' + new URL(scope).pathname + '-'
const build = '__VERSION__'
const current = prefix + build
const files = JSON.parse('__FILES__')
const absolute = (path) => new URL(path, scope).href
const records = new Map(Object.entries(files).map(([name, hash]) => [absolute(name), hash]))
const index = absolute('index.html')
const catalog = absolute('.release-files')
const versions = async () =>
  (await caches.keys()).filter((name) => name.startsWith(prefix) && name !== current)

async function prepare() {
  if (await caches.match(catalog, { cacheName: current })) {
    await self.skipWaiting()
    return
  }
  const prior = (await versions()).at(-1)
  const previous = prior && (await caches.open(prior))
  const manifest = previous && (await previous.match(catalog))
  const old = manifest ? await manifest.json() : {}
  const cache = await caches.open(current)
  const entries = Array.from(records)
  const download = async () => {
    while (entries.length) {
      const [url, hash] = entries.shift()
      const stored = old[url] === hash && (await previous.match(url))
      if (stored) {
        await cache.put(url, stored)
        continue
      }
      // A new release may still be propagating to the CDN. Never promote
      // an incomplete set or combine an old HTML shell with new bundles.
      const resource = new URL(url)
      resource.searchParams.set('asset', hash.slice(0, 16))
      const response = await fetch(resource, { cache: 'no-store', credentials: 'omit' })
      if (response.status !== 200) throw Error('Missing release file')
      const data = await response.arrayBuffer()
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
      if (Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('') !== hash)
        throw Error('Deployment in progress')
      const headers = new Headers(response.headers)
      headers.delete('content-encoding')
      headers.delete('vary')
      headers.set('content-length', String(data.byteLength))
      await cache.put(url, new Response(data, { headers }))
    }
  }
  const done = await Promise.allSettled(Array.from({ length: 5 }, download))
  const failure = done.find((row) => row.status === 'rejected')
  if (failure) {
    await caches.delete(current)
    throw failure.reason
  }
  await cache.put(catalog, new Response(JSON.stringify(Object.fromEntries(records))))
  await self.skipWaiting()
}
self.addEventListener('install', (event) => event.waitUntil(prepare()))

self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      // Retain one prior release for tabs editing a video or starting an export
      // with an older, hashed worker URL. Claiming a tab never navigates it.
      const prior = await versions()
      await Promise.all(prior.slice(0, -1).map((key) => caches.delete(key)))
      await self.clients.claim()
      for (const client of await self.clients.matchAll({ type: 'window' }))
        client.postMessage({ type: 'release', build })
    })(),
  ),
)

async function navigate(request) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3000)
  try {
    const url = new URL(index)
    url.searchParams.set('open', String(Date.now()))
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store', credentials: 'omit' })
    if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
      const html = await response.text()
      if (html.includes('name="gopromap-build"')) {
        // Respond with a synthetic response so the document keeps its original
        // URL (including trailing slash and base path on project Pages).
        const headers = new Headers(response.headers)
        for (const key of ['content-length', 'content-encoding', 'vary']) headers.delete(key)
        headers.set('cache-control', 'no-store')
        return new Response(html, { headers })
      }
    }
  } catch {
    // Offline or a slow/unavailable origin. Use only a complete release.
  } finally {
    clearTimeout(timer)
  }
  return (await caches.match(index, { cacheName: current })) || fetch(request)
}

async function serve(request, url) {
  let response = await caches.match(url, { cacheName: current })
  if (!response && url.startsWith(absolute('assets/'))) {
    for (const old of (await versions()).reverse()) {
      response = await caches.match(url, { cacheName: old })
      if (response) break
    }
  }
  if (!response) return fetch(request)
  const range = request.headers.get('range')
  if (!range) return response
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range)
  if (!match || (!match[1] && !match[2])) return fetch(request)
  const blob = await response.blob()
  const first = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]))
  const last = match[1] && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1
  if (last < first)
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } })
  return new Response(blob.slice(first, last + 1), {
    status: 206,
    headers: {
      'Content-Length': String(last - first + 1),
      'Content-Type': blob.type,
      'Accept-Ranges': 'bytes',
      'Content-Range': 'bytes ' + first + '-' + last + '/' + blob.size,
    },
  })
}

self.addEventListener('fetch', (event) => {
  const r = event.request
  if (r.method !== 'GET' || !r.url.startsWith(scope)) return
  const u = new URL(r.url)
  u.search = ''
  u.hash = ''
  if (r.mode === 'navigate' && (u.href === scope || u.href === index)) {
    event.respondWith(navigate(r))
  } else if (records.has(u.href) || u.href.startsWith(absolute('assets/'))) {
    event.respondWith(serve(r, u.href))
  }
})

self.addEventListener('message', (event) => {
  if (event.data === 'current-build') event.ports[0]?.postMessage(build)
})
