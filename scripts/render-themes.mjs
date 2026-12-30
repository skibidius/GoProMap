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
    const { makeDemo, demoMap } = await import('/lib/demo.mjs')
    const { createScene } = await import('/lib/overlay.mjs')
    const { loadElevation } = await import('/lib/elevation.mjs')
    const [dem, tiles] = await Promise.all([loadElevation('demo'), demoMap()])
    const meta = { ...makeDemo(), dem }
    const draw = createScene(meta, tiles)
    const out = {}
    const c = document.createElement('canvas'),
      ctx = c.getContext('2d')
    c.width = 360
    c.height = 231
    for (const [i, t] of themes.entries()) {
      const s = {
        ...cycleStyle(defaults, t),
        base: 'vector',
        labels: false,
        shape: 'rect',
        motion3d: false,
        stroke: 9.6,
        outline: 3.2,
        markerSize: 166,
        markerColor: '#ffffff',
        pulse: false,
        tilt: [18, 0, 9, 38, 12, 24][i],
        bearing: [-17, 20, 8, -14, -19, 18][i],
        exaggeration: 75,
        terrainAlpha: 98,
        hillshade: 80,
        shade: 100,
        follow: true,
        span: [660, 535, 620, 740, 570, 620][i],
        dataMode: 'off',
        compass: false,
        ends: false,
        x: 0,
        y: 0,
        rim: 0,
        sheen: 0,
        radius: 0,
        size: 50,
        showCredit: false,
      }
      ctx.fillStyle = t.bg
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.save()
      ctx.translate(0, -20)
      draw(ctx, c.width / 0.675, 440, [12.2, 6.6, 19.5, 15.7, 9.3, 17.4][i], s)
      ctx.restore()
      out['themes/' + t.id + '.webp'] = c.toDataURL('image/webp', 0.94).split(',')[1]
    }
    const icon = new Image()
    icon.src = './mark.svg'
    await icon.decode()
    for (const px of [192, 512]) {
      c.width = c.height = px
      ctx.drawImage(icon, 0, 0, px, px)
      out['icon-' + px + '.png'] = c.toDataURL('image/png').split(',')[1]
    }
    return out
  })
  await mkdir('ui/themes', { recursive: true })
  for (const [id, data] of Object.entries(exports))
    await writeFile((id.startsWith('themes/') ? 'ui/' : 'public/') + id, Buffer.from(data, 'base64'))
} finally {
  await browser.close()
  await server.close()
}
