import { clamp, DEG, WORLD, geographic, trackBounds, positionAt, motionAt } from './track.mjs'
import { mapCredits } from './credits.mjs'
import { styleAt } from './keyframes.mjs'
import { sample } from './elevation.mjs'
import { makeCamera, localRoute, projectRoute } from './camera.mjs'
import { drawSurface, vectorAtlas } from './surface.mjs'
import { makeTexture } from './texture.mjs'
import { formatTime } from './style.mjs'

const TAU = Math.PI * 2
const font = 'Inter, "Inter Variable", -apple-system, Arial, sans-serif'
const circle = (c, x, y, r) => {
  c.beginPath()
  c.arc(x, y, r, 0, TAU)
}
const rounded = (c, w, h, r) => {
  c.beginPath()
  c.roundRect(0, 0, w, h, r)
}
function label(c, txt, x, y, size, color, weight = 600, align = 'center', max = 999) {
  c.fillStyle = color
  c.font = weight + ' ' + size + 'px ' + font
  c.textAlign = align
  c.textBaseline = 'middle'
  c.fillText(txt, x, y, max)
}

function rect(w, h, width, height, x, y, r) {
  const scale = Math.min(1, w / width, h / height)
  width *= scale
  height *= scale
  return { x: ((w - width) * x) / 100, y: ((h - height) * y) / 100, w: width, h: height, r: r * scale }
}

export function layout(w, h, s) {
  const ratio = { rect: 0.76, circle: 1, square: 1, wide: 0.55 }[s.shape]
  const width = ((Math.min(w, 1.3 * h) * s.size) / 100) * 1.35
  const height = width * ratio
  const radius = s.shape === 'circle' ? width / 2 : (Math.min(height, width) * s.radius) / 100
  const map = rect(w, h, width, height, s.x, s.y, radius)
  const showData = s.dataMode !== 'off' && s.metrics.length > 0
  const attached =
    showData &&
    s.map &&
    s.dataMode === 'attached' &&
    s.shape !== 'circle' &&
    s.metrics.length <= 3 &&
    s.base !== 'none'
  const chart = s.graph && showData
  const unit = (Math.min(w, 1.5 * h) * s.dataSize) / 100 / 1200
  const cols = Math.max(1, s.metrics.length)
  const data = rect(
    w,
    h,
    Math.max(chart ? 250 : 125, cols * 135) * unit,
    (60 + (chart ? 48 : 0)) * unit,
    s.dataX,
    s.dataY,
    18 * unit,
  )
  return { map: s.map ? map : null, data: showData && !attached ? data : null, attached, chart }
}
const textureCache = new Map()
function texture(ink) {
  if (!textureCache.has(ink)) {
    if (textureCache.size >= 6) textureCache.delete(textureCache.keys().next().value)
    textureCache.set(ink, makeTexture({ ink }))
  }
  return textureCache.get(ink)
}
function panel(c, w, h, r, s, source, box, scratch) {
  rounded(c, w, h, r)
  if (s.shadow) {
    c.save()
    c.shadowColor = 'rgba(0,0,0,' + s.shadow * 0.009 + ')'
    c.shadowBlur = w * c.getTransform().a * 0.082
    c.shadowOffsetY = w * c.getTransform().a * 0.027
    c.fillStyle = 'rgba(0,0,0,0.42)'
    // Restrict the shadow to the outside of the panel.
    c.rect(-w, -h, 3 * w, 3 * h)
    c.clip('evenodd')
    rounded(c, w, h, r)
    c.fill()
    c.restore()
  }
  rounded(c, w, h, r)
  c.clip()
  if (source && s.frost > 0) {
    // Downsample just the glass region instead of filtering a full 5K frame.
    const sw = source.videoWidth || source.width,
      sh = source.videoHeight || source.height
    const sx = sw / scratch.width,
      sy = sh / scratch.height
    const bw = Math.max(12, Math.ceil((w * 1.8) / s.frost)),
      bh = Math.max(8, Math.ceil((h * 1.8) / s.frost))
    let small = scratch.blur
    if (!small) scratch.blur = small = new OffscreenCanvas(bw, bh)
    if (small.width !== bw) small.width = bw
    if (small.height !== bh) small.height = bh
    const d = small.getContext('2d', { alpha: false })
    d.drawImage(source, box.x * sx, box.y * sy, box.w * sx, box.h * sy, 0, 0, bw, bh)
    c.save()
    c.imageSmoothingEnabled = true
    c.drawImage(small, 0, 0, w, h)
    c.restore()
  }
  c.save()
  c.globalAlpha = s.opacity / 100
  c.fillStyle = s.bg
  c.fillRect(0, 0, w, h)
  if (s.sheen) {
    const g = c.createLinearGradient(0, 0, w * 0.7, h)
    g.addColorStop(0, 'rgba(255,255,255,0.48)')
    g.addColorStop(0.4, 'rgba(255,255,255,0.12)')
    g.addColorStop(0.73, 'rgba(210,240,255,0.04)')
    g.addColorStop(1, 'rgba(230,250,255,0.22)')
    c.globalAlpha = s.sheen / 100
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  }
  c.restore()
}
function rim(c, w, h, r, s) {
  if (!s.rim) return
  const g = c.createLinearGradient(0, 0, w * 0.4, h)
  g.addColorStop(0, '#ffffffea')
  g.addColorStop(0.32, '#ffffff63')
  g.addColorStop(0.79, '#ffffff36')
  g.addColorStop(1, '#ffffffa6')
  rounded(c, w, h, r)
  c.strokeStyle = g
  c.lineWidth = s.rim * 2
  c.stroke()
}

function metric(key, p, m, t, s, meta) {
  const us = s.units === 'imperial',
    km = (p?.distance || 0) * (us ? 0.000621371 : 0.001)
  switch (key) {
    case 'speed':
      return [p ? (p.speed * (us ? 2.23694 : 3.6)).toFixed(s.precision) : '—', us ? 'mph' : 'км/ч']
    case 'alt':
      return [p?.alt != null ? Math.round(p.alt * (us ? 3.28084 : 1)) : '—', us ? 'ft' : 'м']
    case 'distance':
      return [p ? km.toFixed(2) : '—', us ? 'mi' : 'км']
    case 'heading':
      return [p ? Math.round(((p.heading % 360) + 360) % 360) + '°' : '—', '']
    case 'time':
      return [formatTime(t), '']
    case 'roll':
      return [meta.hasGyro ? Math.round(m.roll) + '°' : '—', '']
    case 'g':
      return [meta.hasAccel ? m.g.toFixed(2) : '—', 'g']
    case 'coords': {
      if (meta.relative) return ['—', '']
      const pt = p && geographic(p.x, p.y)
      return [pt ? pt.lat.toFixed(4) + '  ' + pt.lon.toFixed(4) : '—', '']
    }
  }
}
const metricIcons = {
  speed: 'M2 19 A11 11 0 1 1 22 19 M12 14 L18 8 M3 13 H5 M12 4 V6 M19 13 H21',
  alt: 'M1 20 L9 4 L14 13 L17 8 L24 20 Z M6 11 L9 13 L12 10',
  distance: 'M4 20 H16 A5 5 0 0 0 16 10 H9 A3 3 0 0 1 9 4 H20 M3 17 L3 23 M21 1 V7',
  heading: 'M5 22 L12 2 L20 22 L12 17 Z',
  roll: 'M1 16 L23 8 M8 9 L16 6 M8 17 L16 14',
  time: 'M22 12 A10 10 0 1 1 2 12 A10 10 0 1 1 22 12 M12 6 V12 L16 15',
  g: 'M2 12 H7 L10 3 L14 21 L17 12 H22',
}
const icons = new Map()
function metricsRow(c, w, h, s, state) {
  c.save()
  const step = w / s.metrics.length
  for (const [i, key] of s.metrics.entries()) {
    const [main, suffix] = metric(key, state.p, state.m, state.t, s, state.meta)
    if (i > 0) {
      c.globalAlpha = 0.29
      c.fillStyle = s.ink
      c.fillRect(i * step - 0.5, h * 0.25, 1, h * 0.5)
      c.globalAlpha = 1
    }
    const k = Math.min(1, step / 144, h / 52)
    c.save()
    c.translate((i + 0.5) * step, h * 0.5)
    c.scale(k, k)
    const size = key === 'coords' ? 12 : String(main).length > 4 ? 21 : 27
    c.font = '700 ' + size + 'px ' + font
    const tw = Math.min(119, c.measureText(main).width)
    c.font = '550 14px ' + font
    const sw = suffix ? c.measureText(suffix).width + 5 : 0
    const icon = metricIcons[key]
    const full = tw + sw + (icon ? 32 : 0)
    if (full > 130) c.scale(130 / full, 130 / full)
    let x = -full / 2
    if (icon) {
      if (!icons.has(icon)) icons.set(icon, new Path2D(icon))
      c.save()
      c.translate(x, -12)
      c.lineCap = c.lineJoin = 'round'
      c.lineWidth = 2.2
      c.strokeStyle = s.accent
      c.stroke(icons.get(icon))
      c.restore()
      x += 32
    }
    label(c, main, x, 1, size, s.ink, 700, 'left', 119)
    c.globalAlpha = 0.9
    label(c, suffix, x + tw + 5, 4, 14, s.ink, 550, 'left')
    c.restore()
  }
  c.restore()
}
function graph(c, w, h, s, state) {
  const { meta, t } = state
  const key = s.graphField,
    gyro = ['g', 'roll'].includes(key)
  const points = gyro ? meta.motion : meta.points
  if (!points.length) return
  const dt = meta.demo ? 25 : meta.duration
  const stride = Math.max(1, Math.floor(points.length / 600))
  let min = Infinity,
    max = -Infinity
  for (let i = 0; i < points.length; i += stride) {
    const n = points[i][key]
    if (n == null) continue
    min = Math.min(n, min)
    max = Math.max(n, max)
  }
  c.save()
  c.translate(16, 6)
  const a = w - 32,
    b = h - 14
  c.lineWidth = 2.2
  c.strokeStyle = s.accent
  c.beginPath()
  let prev = null
  for (let i = 0; i < points.length; i += stride) {
    const p = points[i],
      value = p[key]
    if (value == null) {
      prev = null
      continue
    }
    const x = ((p.t - (gyro ? 0 : s.offset)) / dt) * a,
      y = b - (b * (value - min)) / (max - min || 1)
    if (!prev || p.segment !== prev.segment) c.moveTo(x, y)
    else c.lineTo(x, y)
    prev = p
  }
  c.stroke()
  c.fillStyle = s.ink
  c.fillRect((t / dt) * a, -3, 2, b + 6)
  c.restore()
}

function marker(c, s, t, angle) {
  if (s.marker === 'off') return
  c.save()
  c.rotate(angle)
  c.scale(s.markerSize / 100, s.markerSize / 100)
  if (s.pulse) {
    const phase = (t % 1.6) / 1.6
    circle(c, 0, 0, 16 + phase * 12)
    c.globalAlpha = (1 - phase) * 0.35
    c.fillStyle = s.accent
    c.fill()
    c.globalAlpha = 1
  }
  c.shadowColor = '#081018aa'
  c.shadowBlur = 6 * Math.hypot(c.getTransform().a, c.getTransform().b)
  c.shadowOffsetY = 2
  c.strokeStyle = s.markerColor
  c.fillStyle = s.accent
  c.lineWidth = 3.5
  c.lineJoin = 'round'
  if (s.marker === 'locate') {
    c.save()
    c.shadowBlur = 0
    const light = c.createRadialGradient(0, 0, 10, 0, 0, 38)
    light.addColorStop(0, s.accent + '8c')
    light.addColorStop(1, s.accent + '00')
    c.fillStyle = light
    c.beginPath()
    c.moveTo(0, 0)
    c.arc(0, 0, 39, -2.36, -0.78)
    c.closePath()
    c.fill()
    c.restore()
    circle(c, 0, 0, 13.3)
    c.fill()
    c.shadowColor = 'transparent'
    c.lineWidth = 2.85
    c.stroke()
    c.fillStyle = s.markerColor
    const nav = new Path2D('M0 -8.6 L6.9 6.9 Q7.1 8 6.1 7.3 L0 4 L-6.1 7.3 Q-7.1 8 -6.9 6.9Z')
    c.fill(nav)
    c.restore()
    return
  }
  if (s.marker === 'dot') circle(c, 0, 0, 9)
  if (s.marker === 'arrow') {
    c.beginPath()
    c.moveTo(0, -17)
    c.lineTo(12, 12)
    c.lineTo(0, 7)
    c.lineTo(-12, 12)
    c.closePath()
  }
  if (s.marker === 'pin') {
    c.rotate(-angle)
    c.beginPath()
    c.moveTo(0, 0)
    c.bezierCurveTo(-31, -34, -6, -37, 0, -37)
    c.bezierCurveTo(6, -37, 31, -34, 0, 0)
  }
  if (s.marker === 'bike') {
    c.rotate(-angle)
    circle(c, 0, 0, 17)
  }
  c.fill()
  c.shadowColor = 'transparent'
  c.stroke()
  if (s.marker === 'pin') {
    circle(c, 0, -24, 5)
    c.fillStyle = s.markerColor
    c.fill()
  }
  if (s.marker === 'bike') {
    c.lineWidth = 1.8
    for (const x of [-7, 7]) {
      circle(c, x, 4, 4)
      c.stroke()
    }
    c.stroke(new Path2D('M-7 4L-3 -3H4L7 4M4 -3L0 4H-7M0 4L-4 -6H-7M4 -3L3 -7H6'))
  }
  c.restore()
}
function compass(c, x, y, angle, s) {
  c.save()
  c.translate(x, y)
  const night = s.id === 'dark' || s.id === 'signal'
  circle(c, 0, 0, 14.4)
  c.fillStyle = night ? '#191c22e8' : '#fffffff2'
  c.shadowColor = '#18202a36'
  c.shadowBlur = 4 * c.getTransform().a
  c.shadowOffsetY = 1
  c.fill()
  c.shadowColor = 'transparent'
  c.lineWidth = 0.8
  c.strokeStyle = night ? '#ffffff4d' : '#0000001a'
  c.stroke()
  c.rotate(angle)
  c.fillStyle = '#ff3b41'
  c.fill(new Path2D('M0 -13L-3.1 -8H3.1Z'))
  c.rotate(-angle)
  label(c, 'N', 0, 0.8, 12.4, night ? '#fff' : '#21252b', 720)
  c.restore()
}

function placeNames(c, v, names, local, s, w, h, line, points) {
  c.save()
  const used = []
  const stride = Math.max(1, Math.floor(line.length / 140))
  const dark = s.id === 'dark' || s.id === 'signal'
  for (const row of names) {
    if (used.length >= 7) break
    const p = v.project(local(row))
    let { x, y } = p
    if (p.behind || x < 12 || x > w - 12 || y < 10 || y > h - 10) continue
    const water = row.kind === 'water'
    const size = water ? 11.8 : row.rank < 12 ? 14.1 : 12.8
    c.font = (water ? '520 ' : '610 ') + size + 'px ' + font
    const width = Math.min(106, c.measureText(row.text).width)
    const valid = (u, b) => {
      if (u - width / 2 < 8 || u + width / 2 > w - 8 || b < 13 || b > h - 13) return false
      if (
        s.shape === 'circle' &&
        Math.hypot(Math.abs(u - w / 2) + width / 2, Math.abs(b - h / 2) + 6) > w / 2 - 7
      )
        return false
      if (
        (s.compass && u + width / 2 > w - 45 && b < 47) ||
        (s.showName && b < 36) ||
        (s.scale && b > h - 37 && u < 90)
      )
        return false
      for (const q of used)
        if (q.text === row.text || (Math.abs(q.x - u) < (q.width + width) / 2 + 9 && Math.abs(q.y - b) < 18))
          return false
      if (points) {
        for (let i = 0; i < line.length; i += stride) {
          const q = line[i]
          if (Math.abs(q.x - u) < width / 2 + 6 && Math.abs(q.y - b) < 12) return false
        }
      }
      return true
    }
    const dy = [0, -14, 14, -25, 25].find((d) => valid(x, y + d))
    if (dy === undefined) continue
    y += dy
    used.push({ x, y, width, text: row.text })
    c.lineWidth = 2.7
    c.lineJoin = 'round'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.strokeStyle = dark ? '#111923cb' : water ? '#e7f6ff90' : '#ffffffe2'
    c.fillStyle = water ? (dark ? '#b0dfff' : '#235579') : dark ? '#f0f3ff' : '#303840'
    c.strokeText(row.text, x, y, width)
    c.fillText(row.text, x, y, width)
  }
  c.restore()
}

function horizon(c, w, h, state, s) {
  const { m } = state
  c.save()
  c.translate(w / 2, h / 2)
  const r = Math.min(w, h) * 0.35
  c.lineWidth = 1.5
  c.strokeStyle = s.ink
  c.save()
  c.rotate(-m.roll * DEG)
  for (let i = -6; i <= 6; i++) {
    c.save()
    c.rotate((i * Math.PI) / 18)
    c.globalAlpha = i % 3 ? 0.48 : 0.93
    c.beginPath()
    c.moveTo(0, -r)
    c.lineTo(0, -r + (i % 3 ? 6 : 13))
    c.stroke()
    c.restore()
  }
  c.translate(
    0,
    clamp(m.pitch, -40, 40) * r * 0.009 + (s.view3d && s.motion3d ? m.heave * s.vertical * 0.002 * r : 0),
  )
  for (let j = -2; j <= 2; j++) {
    c.globalAlpha = j ? 0.5 : 1
    c.beginPath()
    const end = j ? r * 0.36 : r * 1.25
    c.moveTo(-end, j * 15)
    c.lineTo(-9, j * 15)
    c.moveTo(9, j * 15)
    c.lineTo(end, j * 15)
    c.stroke()
  }
  c.restore()
  c.lineWidth = 3
  c.strokeStyle = s.accent
  c.stroke(new Path2D('M-34 0H-10L0 7L10 0H34'))
  label(c, Math.round(m.roll) + '°', 0, r * 0.91, 23, s.ink, 650)
  c.restore()
}

function trace(c, pts, first, last, pos, pass, s, scale) {
  const width = s.stroke / scale
  const draw = (color, outline) => {
    c.strokeStyle = color
    c.lineWidth = width + (outline ? (s.outline * 2) / scale : 0)
    c.beginPath()
    if (first >= 0 && pos && !pos.behind && !pass) c.moveTo(pos.x, pos.y)
    let prev = null
    for (let i = first; i <= last; i++) {
      const p = pts[i]
      if (p.behind) {
        prev = null
        continue
      }
      if (p.cut || (!prev && (pass || !pos))) c.moveTo(p.x, p.y)
      else if (s.line === 'speed' && pass && !outline) {
        const hue = clamp(195 - p.speed * 7, -5, 195)
        c.strokeStyle = 'hsl(' + hue + ',90%,59%)'
        c.lineTo(p.x, p.y)
        c.stroke()
        c.beginPath()
        c.moveTo(p.x, p.y)
      } else c.lineTo(p.x, p.y)
      prev = p
    }
    if (pass && pos && !pos.behind && prev) c.lineTo(pos.x, pos.y)
    c.stroke()
  }
  c.save()
  c.globalAlpha = s.lineOpacity / 100
  c.lineJoin = c.lineCap = 'round'
  if (s.line === 'dash') c.setLineDash([width * 2.35, width * 1.6])
  if (s.line === 'dots') c.setLineDash([0.001 / scale, width * 2.45])
  if (s.outline) {
    c.globalAlpha *= 0.94
    draw(s.outlineColor, true)
    c.globalAlpha = s.lineOpacity / 100
  }
  if (pass && s.glow) {
    c.shadowBlur = (s.glow * 0.25 * Math.abs(Math.hypot(c.getTransform().a, c.getTransform().b))) / scale
    c.shadowColor = s.accent
  }
  if (!pass) c.globalAlpha *= 0.94
  draw(pass ? s.accent : s.future, false)
  c.restore()
}

export function createScene(meta, mapData = null) {
  const points = meta.points,
    bounds = trackBounds(points)
  const factor = WORLD * Math.cos((points[0]?.lat || 0) * DEG)
  const path = localRoute(points, bounds, factor, meta.dem)
  const scratch = {}
  let lastStyle, vector
  function mapLayer(c, s, w, h, state) {
    const { p, m, t } = state
    const dem = s.relief ? meta.dem : null
    const local = (pt) => ({
      x: (pt.x - bounds.cx) * factor,
      y: (pt.y - bounds.cy) * factor,
      z: sample(dem, pt.x, pt.y),
    })
    const here = p ? local(p) : null
    const v = makeCamera(s, m, w, h, here, p?.heading || 0, bounds, factor, dem)
    const { scale } = v
    let atlas = null
    if (s.base === 'contours' && !dem) atlas = { repeat: true, bitmap: texture(s.ink) }
    if (s.base === 'image') atlas = meta.imageMap
    if (s.base === 'vector' && mapData?.rows.length) {
      const params = [
        s.id,
        s.bg,
        s.ink,
        s.land,
        s.water,
        s.street,
        s.streetWidth,
        s.waterways,
        s.buildings,
        s.terrain,
        s.labels,
        s.roads,
      ].join('/')
      if (params !== lastStyle) {
        vector = vectorAtlas(mapData, s)
        lastStyle = params
      }
      atlas = vector
    }
    drawSurface(c, v, s, dem, atlas)
    if (points.length) {
      const pos = here ? v.project(here) : null
      const { points: line, index } = projectRoute(path, v, s, t + s.offset)
      if (atlas?.labels?.length) placeNames(c, v, atlas.labels, local, s, w, h, line, s.trace !== 'tail')
      const full = s.trace === 'full'
      if (s.trace === 'both') trace(c, line, Math.max(0, index + 1), line.length - 1, pos, false, s, 1)
      if (index >= 0 || full) trace(c, line, 0, full ? line.length - 1 : index, full ? null : pos, true, s, 1)
      if (s.ends) {
        for (const [pt, color] of [
          [path[0], s.accent],
          [path.at(-1), s.future],
        ]) {
          const q = v.project(pt)
          if (q.behind) continue
          circle(c, q.x, q.y, s.stroke * 0.5 + 2.6)
          c.fillStyle = s.markerColor
          c.fill()
          c.lineWidth = 2.5
          c.strokeStyle = pt === path[0] ? s.accent : color
          c.stroke()
        }
      }
      if (pos && !pos.behind) {
        c.save()
        c.translate(pos.x, pos.y)
        const bearing = p.heading * DEG + v.angle
        marker(c, s, t, Math.atan2(Math.sin(bearing), Math.cos(bearing) * v.cp) + v.bank)
        c.restore()
      }
    }
    if (points.length && s.compass)
      compass(c, s.shape === 'circle' ? w / 2 : w - 25, s.shape === 'circle' ? 30 : 25, v.angle + v.bank, s)
    if (s.showName)
      label(
        c,
        s.title,
        s.shape === 'circle' ? w / 2 : 16,
        s.shape === 'circle' ? h - 45 : 21,
        (14 * s.nameSize) / 100,
        s.ink,
        600,
        s.shape === 'circle' ? 'center' : 'left',
        w * 0.63,
      )
    if (points.length && s.scale) {
      const value = 10 ** Math.floor(Math.log10(72 / scale)),
        dist = value * (value * 5 * scale <= 72 ? 5 : value * 2 * scale <= 72 ? 2 : 1)
      const left = s.shape === 'circle' ? w / 2 - (dist * scale) / 2 : 15
      c.fillStyle = s.ink
      c.fillRect(left, h - 13, dist * scale, 2)
      label(c, dist >= 1000 ? dist / 1000 + ' км' : dist + ' м', left + (dist * scale) / 2, h - 23, 12, s.ink)
    }
    if (!points.length && meta.hasGyro && s.horizon) horizon(c, w, h, state, s)
    else if (!p && points.length) label(c, 'Нет GPS', w / 2, h - 18, 14, s.ink, 650)
  }

  return function render(c, w, h, t, s, source = null) {
    s = styleAt(s, t)
    if (s.visibility <= 0) return
    if (s.visibility < 100) {
      const temp = (scratch.fade ||= new OffscreenCanvas(w, h))
      if (temp.width !== w || temp.height !== h) {
        temp.width = w
        temp.height = h
      }
      const d = temp.getContext('2d')
      d.clearRect(0, 0, w, h)
      render(d, w, h, t, { ...s, keys: [], visibility: 100 }, source)
      c.save()
      c.globalAlpha = s.visibility / 100
      c.drawImage(temp, 0, 0)
      c.restore()
      return
    }
    const p = positionAt(points, t + s.offset)
    if (!p && s.hideLost && points.length) return
    const m = motionAt(meta.motion, t)
    if (s.stabilize && (meta.hasGyro || meta.hasAccel)) {
      const window = (s.stabilize / 100) ** 1.4 * 1.1
      for (let i = -4; i <= 4; i++)
        if (i) {
          const q = motionAt(meta.motion, t + (i * window) / 4)
          m.yaw += q.yaw
          m.roll += q.roll
          m.pitch += q.pitch
          m.heave += q.heave
        }
      m.yaw /= 9
      m.roll /= 9
      m.pitch /= 9
      m.heave /= 9
    }
    const state = { p, m, meta, t }
    scratch.width = w
    scratch.height = h
    const { map, data, attached, chart } = layout(w, h, s)
    if (map) {
      const k = map.w / 300,
        H = map.h / k,
        row = attached ? (s.metrics.length > 2 ? 43 : 53) : 0,
        gh = attached && chart ? 37 : 0
      const r = map.r / k,
        free = s.base === 'none'
      c.save()
      c.translate(map.x, map.y)
      c.scale(k, k)
      if (!free) panel(c, 300, H, r, s, source, map, scratch)
      else {
        rounded(c, 300, H, r)
        c.clip()
      }
      const mh = H - row - gh
      c.save()
      c.beginPath()
      c.rect(0, 0, 300, mh)
      c.clip()
      mapLayer(c, s, 300, mh, state)
      c.restore()
      if (attached) {
        c.save()
        c.translate(0, mh)
        c.fillStyle = s.bg
        c.globalAlpha = 0.44
        c.fillRect(0, 0, 300, row + gh)
        c.globalAlpha = 0.24
        c.fillStyle = s.ink
        c.fillRect(0, 0, 300, 1)
        c.globalAlpha = 1
        if (gh) {
          graph(c, 300, gh, s, state)
          c.translate(0, gh)
        }
        metricsRow(c, 300, row, s, state)
        c.restore()
      }
      if (!free) rim(c, 300, H, r, s)
      c.restore()
    }
    if (data) {
      const H = 60 + (chart ? 48 : 0),
        k = data.h / H,
        W = data.w / k
      c.save()
      c.translate(data.x, data.y)
      c.scale(k, k)
      panel(c, W, H, 18, s, source, data, scratch)
      if (chart) graph(c, W, 48, s, state)
      c.save()
      c.translate(0, chart ? 48 : 0)
      metricsRow(c, W, 60, s, state)
      c.restore()
      rim(c, W, H, 18, s)
      c.restore()
    }
    const credit =
      s.showCredit &&
      mapCredits(s, meta, mapData)
        .map((r) => r.short)
        .join(' · ')
    if (map && credit && s.showCredit) {
      const fontSize = Math.max(7, Math.min(w * 0.011, h * 0.02))
      c.save()
      const text = credit
      c.font = '500 ' + fontSize + 'px ' + font
      const tw = Math.min(w * 0.84, c.measureText(text).width + fontSize)
      const x = map.x + map.w / 2 > w * 0.5 ? w * 0.01 : w - tw - w * 0.01
      const y = map.y + map.h / 2 > h * 0.5 ? h - fontSize * 1.55 - h * 0.014 : h * 0.014
      c.shadowColor = '#000d'
      c.shadowBlur = fontSize * 0.48
      c.lineWidth = fontSize * 0.2
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      c.strokeStyle = '#10181b61'
      c.strokeText(text, x + tw / 2, y + fontSize * 0.79, tw - 5)
      label(c, text, x + tw / 2, y + fontSize * 0.79, fontSize, '#fff', 500, 'center', tw - 5)
      c.restore()
    }
  }
}
