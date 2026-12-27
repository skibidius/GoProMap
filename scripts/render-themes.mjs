import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { writeFile, mkdir } from 'node:fs/promises'

// Render our actual shader with the local Swiss example, never user videos.
const server = await createServer({ server: { host: '127.0.0.1' } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
try {
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0])
  const exports = await page.evaluate(async () => {
    const { defaults, themes, cycleStyle } = await import('/lib/style.mjs')
    const { makeDemo } = await import('/lib/demo.mjs')
    const { createScene } = await import('/lib/overlay.mjs')
    const { loadElevation } = await import('/lib/elevation.mjs')
    const dem = await loadElevation('demo'),
      meta = makeDemo()
    const out = {}
    const c = document.createElement('canvas')
    c.width = 360
    c.height = 198
    const ctx = c.getContext('2d')
    for (const [i, t] of themes.entries()) {
      const x = [-0.02, 0.13, -0.04, -0.15, -0.025, -0.11][i],
        y = [-0.01, -0.11, 0.04, 0.11, -0.19, -0.12][i]
      const points = meta.points.map((p) => ({ ...p, x: p.x + x / 16384, y: p.y + y / 16384 }))
      const draw = createScene({ ...meta, points, dem })
      const s = {
        ...cycleStyle(defaults, t),
        shape: 'wide',
        motion3d: false,
        stroke: 9,
        outline: 3,
        markerSize: 142,
        markerColor: '#ffffff',
        pulse: true,
        tilt: [37, 20, 47, 45, 38, 53][i],
        bearing: [5, 9, -8, -14, 12, 10][i],
        sun: [241, 210, 270, 265, 280, 185][i],
        exaggeration: 60,
        terrainAlpha: 91,
        hillshade: 80,
        shade: 85,
        zoom: 156,
        dataMode: 'off',
        compass: false,
        ends: false,
        x: 0,
        y: 0,
        rim: 0,
        sheen: 0,
        radius: 0,
        size: 50,
      }
      ctx.fillStyle = t.bg
      ctx.fillRect(0, 0, c.width, c.height)
      draw(ctx, c.width / 0.675, 440, 13.55, s)
      out[t.id] = c.toDataURL('image/webp', 0.94).split(',')[1]
    }
    return out
  })
  await mkdir('public/themes', { recursive: true })
  for (const [id, data] of Object.entries(exports))
    await writeFile('public/themes/' + id + '.webp', Buffer.from(data, 'base64'))
} finally {
  await browser.close()
  await server.close()
}
