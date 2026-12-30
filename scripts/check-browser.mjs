import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'

const prefix = '/GoProMap/'
const base = resolve('dist')
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
}
const server = createServer(async (req, res) => {
  try {
    if (!req.url.startsWith(prefix)) throw Error()
    const file = resolve(base, req.url.split('?')[0].slice(prefix.length) || 'index.html')
    if (!file.startsWith(base + sep)) throw Error()
    const data = await readFile(file)
    const type = mime[extname(file)] || 'application/octet-stream'
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if (range) {
      const start = +range[1],
        end = range[2] ? +range[2] : data.length - 1
      res.writeHead(206, {
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Content-Range': 'bytes ' + start + '-' + end + '/' + data.length,
        'Content-Length': end - start + 1,
      })
      res.end(data.subarray(start, end + 1))
    } else {
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': data.length })
      res.end(data)
    }
  } catch {
    res.writeHead(404)
    res.end()
  }
})
const remote = process.env.TEST_URL
if (!remote) await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = remote || 'http://127.0.0.1:' + server.address().port + prefix
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('requestfailed', (r) => {
    if (r.url().includes('sw.js')) console.log(r.failure())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') console.error(e.text().slice(0, 200))
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const ready = async () => {
    await page.waitForFunction(
      () =>
        document.querySelector('video')?.readyState >= 2 && document.querySelector('video').currentTime > 10,
    )
    await page.waitForFunction(() => document.querySelector('canvas.overlay')?.width > 100)
  }
  page.setDefaultTimeout(25000)
  await page.goto(url)
  await ready()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  console.log('Online launch and service worker OK')
  await click('Тема интерфейса')
  await click('Тёмная')
  await page.context().setOffline(true)
  await page.reload()
  await ready()
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  await click('Тема интерфейса')
  await click('Светлая')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light')
  await page.waitForFunction(
    () => [...document.querySelectorAll('.themeImage img')].filter((el) => el.naturalWidth > 0).length === 6,
  )
  await click('Карта')
  const credit = page.getByRole('switch', { name: 'Источники в кадре' })
  await credit.waitFor()
  const checkSignature = (visible) =>
    page.waitForFunction((expected) => {
      const canvas = document.querySelector('canvas.overlay')
      const data = canvas
        .getContext('2d')
        .getImageData(
          canvas.width * 0.56,
          canvas.height * 0.92,
          canvas.width * 0.44,
          canvas.height * 0.08,
        ).data
      return data.some((value, i) => i % 4 === 3 && value > 40) === expected
    }, visible)
  await checkSignature(true)
  await credit.click()
  await checkSignature(false)
  await click('Экспорт')
  const dialogSwitch = page.locator('.dialogBody').getByRole('switch', { name: 'Источники в кадре' })
  assert.equal(await dialogSwitch.getAttribute('aria-checked'), 'false')
  await dialogSwitch.click()
  await checkSignature(true)
  await click('Закрыть')
  await click('Стиль')
  console.log('Offline launch, appearance and visible attribution OK')
  await click('Material')
  await click('Круг')
  await click('Отменить (⌘/Ctrl Z)')
  await page.keyboard.press('KeyK')
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('video').currentTime > 17)
  const size = page.getByLabel('Размер числом', { exact: true })
  await size.fill('32')
  await size.press('Enter')
  assert.equal(await page.locator('.timelineKey').count(), 2)
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(() => document.querySelector('video').currentTime < 14)
  await page.waitForFunction(() => document.querySelector('[aria-label="Размер числом"]').value === '28')
  await click('Карта')
  await page.getByLabel('Ориентация', { exact: true }).selectOption('camera')
  await click('Данные')
  await page.getByRole('switch', { name: 'Показать график' }).click()
  await click('Трек')
  await page.locator('#gpx-input').setInputFiles({
    name: 'test.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx><trk><trkseg><trkpt lat="47" lon="10"/><trkpt lat="47.01" lon="10.002"/><trkpt lat="47.006" lon="10.004"/></trkseg></trk></gpx>',
    ),
  })
  await page.getByText('test.gpx').waitFor()
  console.log('Presets, animation, sensors and GPX OK')
  await page.evaluate(() => {
    window.showSaveFilePicker = undefined
  })
  await page.keyboard.press('KeyI')
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('video').currentTime > 17)
  await page.keyboard.press('KeyO')
  await click('Экспорт')
  const download = page.waitForEvent('download')
  await click('Сохранить MP4')
  console.log('Exporting', await page.locator('.dialogBody').innerText())
  const movie = await download
  assert.equal(await movie.failure(), null)
  await click('Готово')
  await page
    .locator('#video-input')
    .setInputFiles({ name: 'route.mp4', mimeType: 'video/mp4', buffer: await readFile(await movie.path()) })
  await page.waitForFunction(
    () => document.querySelector('video').duration < 5.2 && document.querySelector('video').duration > 4.9,
  )
  console.log('Offline MP4 export and re-import OK')
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [390, 844],
    [360, 780],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(140)
    const metrics = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.querySelector('.frame').getBoundingClientRect().width,
      document.querySelector('.inspector').getBoundingClientRect().right,
    ])
    assert.ok(metrics[0] <= width && metrics[1] > 200 && metrics[2] <= width + 1, metrics.join())
  }
  console.log('Desktop and mobile geometry OK')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  if (server.listening) server.close()
}
