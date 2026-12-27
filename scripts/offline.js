// Only immutable application files, never imported clips, GPX files or map tiles.
const prefix = 'GoProMap-' + new URL(self.registration.scope).pathname + '-'
const version = prefix + '__VERSION__'
const urls = [/* ASSETS */].flat().map((path) => new URL(path, self.registration.scope).href)
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(urls)))
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== version) await caches.delete(key)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  const url =
    request.url === self.registration.scope
      ? new URL('index.html', self.registration.scope).href
      : request.url
  if (!urls.includes(url)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(version)
      const response = await cache.match(url)
      if (!response) return fetch(request)
      const range = request.headers.get('range')
      if (!range) return response
      const match = /^bytes=(\d+)-(\d*)$/i.exec(range)
      if (!match) return fetch(request)
      const blob = await response.blob()
      const first = Number(match[1]),
        last = Math.min(Number(match[2] || blob.size - 1), blob.size - 1)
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
    })(),
  )
})
