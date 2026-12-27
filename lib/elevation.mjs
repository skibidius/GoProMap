import { clamp, trackBounds, WORLD, DEG } from './track.mjs'

const PIXELS = 512
const memory = new Map()
export const alpineCenter = [(8617 + 0.5) / 16384, (5746 + 0.5) / 16384]

export function elevationPlan(points, settings) {
  if (!points.length) return null
  const b = trackBounds(points)
  const metres = WORLD * Math.cos(points[0].lat * DEG)
  const overview = Math.max(b.w, b.h * 1.6, 42 / metres) * 1.6
  const frames = settings.keys?.length ? settings.keys.map((k) => k.values) : [settings]
  const current = Math.max(
    ...frames.map((k) => (settings.follow ? k.span / metres : (overview * 100) / k.zoom)),
  )
  const span = Math.max(current, 0.000002)
  for (let z = clamp(Math.round(Math.log2(1 / span)), 0, 14); z >= 0; z--) {
    const n = 2 ** z
    const pad = Math.min(0.48, span * 1.25)
    const x0 = Math.floor((b.cx - b.w / 2 - pad) * n),
      x1 = Math.floor((b.cx + b.w / 2 + pad) * n)
    const y0 = clamp(Math.floor((b.cy - b.h / 2 - pad) * n), 0, n - 1),
      y1 = clamp(Math.floor((b.cy + b.h / 2 + pad) * n), 0, n - 1)
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 12) continue
    return { x0, y0, cols: x1 - x0 + 1, rows: y1 - y0 + 1, z, key: [z, x0, x1, y0, y1].join('-') }
  }
  return null
}

async function fetchHeights(url, signal) {
  if (memory.has(url)) return memory.get(url)
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timer = setTimeout(cancel, 16000)
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' })
    if (!response.ok) throw Error('HTTP ' + response.status)
    const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none' })
    const canvas = new OffscreenCanvas(PIXELS, PIXELS),
      c = canvas.getContext('2d', { willReadFrequently: true })
    if (bitmap.width !== PIXELS || bitmap.height !== PIXELS) {
      bitmap.close()
      throw Error('Неизвестный формат тайла')
    }
    c.drawImage(bitmap, 0, 0)
    bitmap.close()
    const { data } = c.getImageData(0, 0, PIXELS, PIXELS)
    const heights = new Float32Array(PIXELS * PIXELS)
    for (let i = 0; i < heights.length; i++) {
      const val = data[4 * i] * 256 + data[4 * i + 1] + data[4 * i + 2] / 256 - 32768
      heights[i] = val < -12000 || val > 10000 ? 0 : val
    }
    if (memory.size >= 15) memory.delete(memory.keys().next().value)
    memory.set(url, heights)
    return heights
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

export async function loadElevation(plan, signal, progress = () => {}) {
  const example = plan === 'demo'
  const { x0, y0, z, cols, rows } = example ? { x0: 8617, y0: 5746, z: 14, cols: 1, rows: 1 } : plan
  const n = 2 ** z,
    width = cols * PIXELS,
    height = rows * PIXELS
  const heights = new Float32Array(width * height)
  let i = 0,
    done = 0
  async function pump() {
    while (i < cols * rows) {
      if (signal?.aborted) throw new DOMException('Отменено', 'AbortError')
      const a = i++,
        u = a % cols,
        v = Math.floor(a / cols)
      const url = example
        ? import.meta.env.BASE_URL + 'alpine.webp'
        : 'https://tiles.mapterhorn.com/' + z + '/' + ((((x0 + u) % n) + n) % n) + '/' + (y0 + v) + '.webp'
      const block = await fetchHeights(url, signal)
      for (let y = 0; y < PIXELS; y++) {
        heights.set(block.subarray(y * PIXELS, (y + 1) * PIXELS), (y + v * PIXELS) * width + u * PIXELS)
      }
      progress(++done / (cols * rows))
    }
  }
  await Promise.all([pump(), pump(), pump()])
  return {
    x: x0 / n,
    y: y0 / n,
    step: 1 / (n * PIXELS),
    width,
    height,
    heights,
    credit: example ? '© swisstopo · Mapterhorn' : '© Mapterhorn · mapterhorn.com/attribution',
    key: example ? 'demo' : plan.key,
  }
}

export function sample(dem, x, y) {
  if (!dem) return 0
  const { width: w, height: h, heights: m } = dem
  const u = clamp((x - dem.x) / dem.step - 0.5, 0, w - 1.00001)
  const v = clamp((y - dem.y) / dem.step - 0.5, 0, h - 1.00001)
  const i = Math.floor(u),
    j = Math.floor(v),
    offset = j * w + i
  const dx = u - i,
    dy = v - j
  const top = m[offset] + dx * (m[offset + 1] - m[offset])
  const bottom = m[offset + w] + dx * (m[offset + w + 1] - m[offset + w])
  return top + (bottom - top) * dy
}
