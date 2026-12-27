import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { clamp, trackBounds, WORLD, DEG } from './track.mjs'

const attribution = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap'
const source = 'https://tiles.openfreemap.org/planet'
const tileCache = new Map()
let planet

export function tilePlan(points, settings) {
  const b = trackBounds(points)
  const northScale = WORLD * Math.cos((points[0]?.lat || 0) * DEG)
  const span = settings.follow
    ? settings.span / northScale
    : (Math.max(b.w, b.h * 1.5, 35 / northScale) * 1.5 * 100) / settings.zoom
  const pad = span * (settings.tilt > 30 ? 1.5 : 0.94)
  let z = clamp(Math.round(Math.log2(1.25 / span)), 0, 14)
  for (; z >= 0; z--) {
    const n = 2 ** z
    const x0 = Math.floor((b.cx - b.w / 2 - pad) * n),
      x1 = Math.floor((b.cx + b.w / 2 + pad) * n)
    const y0 = Math.max(0, Math.floor((b.cy - b.h / 2 - pad) * n)),
      y1 = Math.min(n - 1, Math.floor((b.cy + b.h / 2 + pad) * n))
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 20) continue
    const list = []
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) list.push({ x, y, z })
    return { key: [z, x0, x1, y0, y1].join('/'), list }
  }
}

async function fetchData(url, json = false) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12500)
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' })
    if (!response.ok) throw Error('HTTP ' + response.status)
    return json ? await response.json() : await response.arrayBuffer()
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchMap(plan, progress = () => {}, signal) {
  const catalog = (planet ||= await fetchData(source, true))
  const template = catalog.tiles[0]
  if (new URL(template).origin !== 'https://tiles.openfreemap.org') throw Error('Неизвестный сервер карт')
  const rows = []
  let index = 0,
    size = 0,
    failed = false
  async function next() {
    try {
      while (index < plan.list.length && !failed) {
        if (signal?.aborted) throw new DOMException('Отменено', 'AbortError')
        const { x, y, z } = plan.list[index++],
          n = 2 ** z
        const url = template
          .replace('{x}', ((x % n) + n) % n)
          .replace('{y}', y)
          .replace('{z}', z)
        const data = tileCache.get(url) || (await fetchData(url))
        size += data.byteLength
        if (size > 45 * 1024 * 1024) throw Error('Слишком большая область')
        if (tileCache.size >= 32) tileCache.delete(tileCache.keys().next().value)
        tileCache.set(url, data)
        rows.push({ x, y, z, data })
        progress(rows.length / plan.list.length)
      }
    } catch (error) {
      failed = true
      planet = null
      throw error
    }
  }
  await Promise.all([next(), next(), next(), next()])
  return { key: plan.key, rows, attribution }
}

export function paintTile(data, style, px = 768) {
  const tile = new OffscreenCanvas(px, px)
  if (!data.byteLength) return { tile, labels: [] }
  const layers = new VectorTile(new PbfReader(new Uint8Array(data))).layers
  const c = tile.getContext('2d')
  c.scale(px / 512, px / 512)
  c.lineCap = c.lineJoin = 'round'
  const draw = (name, color, alpha, width = 0, keep = () => true) => {
    const l = layers[name]
    if (!l) return
    c.fillStyle = c.strokeStyle = color
    c.globalAlpha = alpha
    c.lineWidth = width || 1
    c.beginPath()
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i)
      if (!keep(f.properties.class, f.properties)) continue
      const k = 512 / f.extent
      for (const row of f.loadGeometry()) {
        for (let j = 0; j < row.length; j++) {
          const { x, y } = row[j]
          if (!j) c.moveTo(x * k, y * k)
          else c.lineTo(x * k, y * k)
        }
        if (!width) c.closePath()
      }
    }
    if (width) c.stroke()
    else c.fill()
  }
  if (style.terrain) {
    draw('landcover', style.land, 0.48)
    draw('landuse', style.land, 0.34, 0, (k) =>
      ['forest', 'cemetery', 'grass', 'park', 'recreation_ground', 'wood', 'meadow'].includes(k),
    )
    draw('park', style.land, 0.23)
  }
  if (style.waterways) {
    draw('water', style.water, 0.92)
    draw('waterway', style.water, 0.86, 1.8)
  }
  if (style.buildings) draw('building', style.ink, 0.17)
  if (style.roads) {
    const s = style.streetWidth / 100
    const major = ['motorway', 'primary', 'trunk', 'secondary', 'tertiary']
    draw('transportation', style.street, 0.31, 1.5 * s, (k) => !major.includes(k))
    draw('transportation', style.street, 0.53, 2.4 * s, (k) =>
      ['minor', 'residential', 'service'].includes(k),
    )
    draw('transportation', style.street, 0.94, 4.7 * s, (k) => major.includes(k))
  }
  const labels = []
  if (style.labels) {
    const l = layers.place
    if (l)
      for (let i = 0; i < l.length; i++) {
        const f = l.feature(i),
          p = f.properties,
          label = p['name:ru'] || p.name
        if (!label || p.rank > 11) continue
        const point = f.loadGeometry()[0][0]
        labels.push([point.x / f.extent, point.y / f.extent, String(label).slice(0, 26)])
      }
  }
  return { tile, labels }
}
