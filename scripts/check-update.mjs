import { chromium } from 'playwright-core'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve, sep, extname } from 'node:path'
import assert from 'node:assert/strict'

// Reproduce a legacy cache-first install and two consecutive deployments
// behind aggressive HTTP caching. Keep one editor with user changes open.
const prefix = '/GoProMap/'
const base = resolve('dist')
const first = JSON.parse(readFileSync('dist/release.json')).id
const second = '1a2b3c4d5e6f7081'
const third = 'ffeeddccbbaa9900'
const original = readFileSync('dist/index.html', 'utf8')
const sha = (value) => createHash('sha256').update(value).digest('hex')
const bytes = readFileSync('dist/sw.js', 'utf8')
const legacy = `self.addEventListener('install',e=>e.waitUntil(caches.open('GoProMap-/GoProMap/-old').then(c=>c.add('./index.html'))))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate'&&!new URL(e.request.url).search)e.respondWith(caches.match('./index.html'))})`
let version = 'legacy',
  broken = false
let movieGets = 0
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
const server = createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (!url.pathname.startsWith(prefix)) throw Error()
    const file = resolve(base, url.pathname.slice(prefix.length) || 'index.html')
    if (!file.startsWith(base + sep)) throw Error()
    const index = original.replace(first, version)
    let data = readFileSync(file)
    if (file.endsWith('release.json')) data = JSON.stringify({ id: version })
    if (file.endsWith('sw.js'))
      data =
        version === 'legacy' ? legacy : bytes.replaceAll(first, version).replaceAll(sha(original), sha(index))
    if (file.endsWith('index.html')) {
      data =
        version === 'legacy'
          ? '<title>v1</title><script>navigator.serviceWorker.register("./sw.js")</script>'
          : index
      if (broken && url.searchParams.has('asset')) data = 'old CDN contents'
    }
    if (file.endsWith('alps.mp4') && url.searchParams.has('asset')) movieGets++
    res.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'public,max-age=86400',
    })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + server.address().port + prefix
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
const context = await browser.newContext()
const waitBuild = (page, v) =>
  page.waitForFunction(
    (id) =>
      document.querySelector('[name="gopromap-build"]')?.content === id &&
      document.querySelector('.inspector'),
    v,
  )
const worker = (page, id) =>
  page.waitForFunction(
    async (id) =>
      (await caches.keys()).some((n) => n.endsWith(id)) &&
      !!navigator.serviceWorker.controller &&
      (await caches
        .match(new URL('.release-files', location.href).href, { cacheName: 'GoProMap-/GoProMap/-' + id })
        .then(Boolean)),
    id,
  )
try {
  const stale = await context.newPage()
  stale.setDefaultTimeout(13000)
  await stale.goto(url)
  await stale.waitForFunction(() => !!navigator.serviceWorker.controller)
  await stale.evaluate(() =>
    navigator.serviceWorker.addEventListener('message', (e) => {
      window.activated = e.data.build
    }),
  )
  version = first
  await stale.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()))
  await stale.waitForFunction((id) => window.activated === id, first)
  await worker(stale, first)
  await stale.waitForFunction(async () => {
    const r = await navigator.serviceWorker.getRegistration()
    return r.active?.state === 'activated' && !r.installing && !r.waiting
  })
  const tab = await context.newPage()
  tab.setDefaultTimeout(13000)
  await tab.goto(url)
  await waitBuild(tab, first)
  console.log('Legacy migration with an old tab still open OK')
  const size = tab.getByLabel('Размер числом', { exact: true })
  await size.fill('39')
  await size.press('Enter')
  version = second
  const another = await context.newPage()
  await another.goto(url)
  await waitBuild(another, second)
  await worker(another, second)
  await tab.getByRole('button', { name: 'Доступно обновление' }).waitFor()
  assert.equal(await size.inputValue(), '39')
  assert.equal(movieGets, 1)
  console.log('Fresh first navigation, unchanged media reused, active edit preserved OK')
  await tab.getByRole('button', { name: 'Доступно обновление' }).click()
  await tab.locator('dialog').getByRole('button', { name: 'Обновить', exact: true }).click()
  await waitBuild(tab, second)
  version = third
  broken = true
  await tab.evaluate(async (id) => {
    const reg = await navigator.serviceWorker.register('./sw.js?build=' + id, { updateViaCache: 'none' })
    const w = reg.installing
    if (w)
      await new Promise((r) =>
        w.addEventListener('statechange', () => {
          if (['redundant', 'activated'].includes(w.state)) r()
        }),
      )
  }, third)
  assert.equal(
    await tab.evaluate((id) => caches.keys().then((keys) => keys.some((n) => n.endsWith(id))), third),
    false,
  )
  await context.setOffline(true)
  await tab.goto(url + '?test=offline')
  await waitBuild(tab, second)
  const range = await tab.evaluate(async () => {
    const r = await fetch('./alps.mp4', { headers: { Range: 'bytes=0-63' } })
    return [r.status, (await r.arrayBuffer()).byteLength]
  })
  assert.deepEqual(range, [206, 64])
  console.log('Incomplete deployment rejected, offline query and video ranges OK')
} finally {
  await browser.close()
  server.close()
}
