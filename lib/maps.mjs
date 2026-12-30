import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { clamp, trackBounds, WORLD, DEG } from './track.mjs'

export const attribution = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap'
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

// The same geometry is reused when the user changes palette or layer
// visibility. A weak key lets large regions go when a clip is closed.
const geometry = new WeakMap()
const landTypes = new Set(['forest', 'wood', 'scrub', 'garden', 'nature_reserve', 'national_park'])
const greenTypes = new Set([
  'grass',
  'grassland',
  'meadow',
  'park',
  'recreation_ground',
  'golf_course',
  'farmland',
  'orchard',
  'allotments',
  'village_green',
  'cemetery',
  'pitch',
  'heath',
])
const highway = new Set(['motorway', 'primary', 'trunk'])
const street = new Set(['minor', 'residential', 'unclassified', 'living_street'])
function roadGroup(p) {
  const k = p.class
  if (k === 'ferry' || p.brunnel === 'tunnel') return
  if (highway.has(k)) return 'main'
  if (k === 'secondary' || k === 'tertiary') return 'collector'
  if (street.has(k)) return 'street'
  if (k === 'service' || k === 'pedestrian') return 'lane'
  if (k === 'track' || k === 'path') return 'path'
  if (k === 'rail' || k === 'transit') return 'rail'
}
function geometryOf(data) {
  if (geometry.has(data)) return geometry.get(data)
  const layers = new VectorTile(new PbfReader(new Uint8Array(data))).layers
  const lines = new Map(),
    labels = []
  function add(name, group, fill = true) {
    const l = layers[name]
    if (!l) return
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i)
      const key = typeof group === 'function' ? group(f.properties) : group
      if (!key) continue
      if (!lines.has(key)) lines.set(key, new Path2D())
      const path = lines.get(key)
      const scale = 512 / f.extent
      for (const row of f.loadGeometry()) {
        for (let j = 0; j < row.length; j++) {
          const { x, y } = row[j]
          if (!j) path.moveTo(x * scale, y * scale)
          else path.lineTo(x * scale, y * scale)
        }
        if (fill) path.closePath()
      }
    }
  }
  for (const name of ['landcover', 'landuse'])
    add(name, (p) => {
      const land = p.subclass || p.class
      if (landTypes.has(land) || landTypes.has(p.class)) return 'woods'
      if (greenTypes.has(land) || greenTypes.has(p.class)) return 'green'
      if (['residential', 'commercial', 'retail', 'industrial'].includes(p.class)) return 'district'
      if (['bare_rock', 'rock', 'sand', 'scree'].includes(land)) return 'rock'
    })
  add('park', 'park')
  add('water', 'water')
  add('waterway', (p) => (p.class === 'river' ? 'river' : 'creek'), false)
  add('building', 'houses')
  add('transportation', roadGroup, false)
  for (const name of ['place', 'water_name', 'mountain_peak']) {
    const layer = layers[name]
    if (!layer) continue
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i),
        p = f.properties
      if (name === 'mountain_peak' && (p.class !== 'peak' || p.rank > 6)) continue
      if (name === 'water_name' && !['lake', 'ocean', 'sea', 'bay', 'reservoir'].includes(p.class)) continue
      if (['country', 'continent', 'province', 'state'].includes(p.class)) continue
      const text = p.name || p['name:latin'] || p['name:ru']
      if (!text || text.length > 36) continue
      const point = f.loadGeometry()[0]?.[0]
      if (!point || point.x < 0 || point.x >= f.extent || point.y < 0 || point.y >= f.extent) continue
      const kind = name === 'water_name' ? 'water' : name === 'place' ? 'place' : 'peak'
      const rank = Number(p.rank ?? 24) + (kind === 'water' ? 6 : kind === 'peak' ? 15 : 0)
      labels.push([
        point.x / f.extent,
        point.y / f.extent,
        text.replace(/\s[A-Z]{2}$/, '').slice(0, 26),
        rank,
        kind,
      ])
    }
  }
  const record = { lines, labels }
  geometry.set(data, record)
  return record
}

export function paintTile(data, style, px = 768) {
  const tile = new OffscreenCanvas(px, px)
  if (!data.byteLength) return { tile, labels: [] }
  const { lines, labels } = geometryOf(data)
  const c = tile.getContext('2d')
  c.scale(px / 512, px / 512)
  c.lineCap = c.lineJoin = 'round'
  const dark = ['dark', 'signal'].includes(style.id)
  const topo = style.id === 'alpine'
  const fill = (key, color, alpha) => {
    if (!lines.has(key)) return
    c.fillStyle = color
    c.globalAlpha = alpha
    c.fill(lines.get(key))
  }
  const draw = (key, color, alpha, width, dash = []) => {
    if (!lines.has(key)) return
    c.strokeStyle = color
    c.globalAlpha = alpha
    c.lineWidth = width
    c.setLineDash(dash)
    c.stroke(lines.get(key))
  }
  if (style.terrain) {
    fill('district', style.bg, 0.42)
    fill('rock', style.ink, 0.065)
    fill('green', style.land, 0.48)
    fill('woods', style.land, 0.85)
    fill('park', style.land, 0.42)
  }
  if (style.waterways) {
    draw('water', style.ink, 0.11, 1.35)
    fill('water', style.water, 1)
    draw('creek', style.water, 0.81, 1.28)
    draw('river', style.water, 0.98, 2.4)
  }
  if (style.buildings) {
    fill('houses', style.ink, dark ? 0.13 : 0.105)
    draw('houses', style.ink, 0.06, 0.55)
  }
  if (style.roads) {
    const s = style.streetWidth / 100
    const base = style.street
    const edge = dark ? '#10131c' : topo ? '#857e64' : '#89929a'
    draw('rail', edge, dark ? 0.47 : 0.35, 1.6 * s)
    draw('rail', base, 0.58, 0.8 * s, [3, 3])
    draw('path', topo ? '#735635' : edge, topo ? 0.57 : 0.37, 1.3 * s, [3.2, 3.8])
    draw('lane', base, 0.88, 1.63 * s)
    draw('street', edge, dark ? 0.6 : 0.18, 3.53 * s)
    draw('street', base, 0.91, 2.65 * s)
    draw('collector', edge, dark ? 0.64 : 0.23, 5.21 * s)
    draw('main', edge, dark ? 0.72 : 0.29, 6.51 * s)
    draw('collector', base, 0.99, 4.27 * s)
    draw('main', style.id === 'material' ? '#ffcd72' : base, 1, 5.21 * s)
  }
  return { tile, labels: style.labels ? labels : [] }
}
