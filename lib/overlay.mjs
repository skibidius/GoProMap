import { clamp, DEG, WORLD, geographic, trackBounds, positionAt, motionAt, lowerIndex } from './track.mjs'
import { styleAt } from './keyframes.mjs'
import { paintTile } from './maps.mjs'
import { makeTexture, dots } from './texture.mjs'
import { formatTime } from './style.mjs'

const TAU = Math.PI * 2
const font = 'Inter, "Inter Variable", Arial, sans-serif'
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
  circle(c, 0, 0, 17)
  c.fillStyle = s.bg
  c.globalAlpha = 0.6
  c.fill()
  c.globalAlpha = 1
  c.lineWidth = 1
  c.strokeStyle = s.ink
  c.globalAlpha = 0.3
  c.stroke()
  c.globalAlpha = 1
  c.rotate(angle)
  c.fillStyle = s.accent
  c.beginPath()
  c.moveTo(0, -19)
  c.lineTo(4, -11)
  c.lineTo(-4, -11)
  c.fill()
  c.rotate(-angle)
  label(c, 'N', 0, 1.5, 15, s.ink, 700)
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
  c.translate(0, clamp(m.pitch, -40, 40) * r * 0.009)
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
    if (first >= 0 && pos && !pass) c.moveTo(pos.x, pos.y)
    let prev = null
    for (let i = first; i <= last; i++) {
      const p = pts[i]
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
    if (pass && pos) c.lineTo(pos.x, pos.y)
    c.stroke()
  }
  c.save()
  c.globalAlpha = s.lineOpacity / 100
  c.lineJoin = c.lineCap = 'round'
  if (s.line === 'dash') c.setLineDash([width * 2.35, width * 1.6])
  if (s.line === 'dots') c.setLineDash([0.001 / scale, width * 2.45])
  if (s.outline) {
    c.globalAlpha *= 0.55
    draw(s.outlineColor, true)
    c.globalAlpha = s.lineOpacity / 100
  }
  if (pass && s.glow) {
    c.shadowBlur = (s.glow * 0.25 * Math.abs(Math.hypot(c.getTransform().a, c.getTransform().b))) / scale
    c.shadowColor = s.accent
  }
  if (!pass) c.globalAlpha *= 0.78
  draw(pass ? s.accent : s.future, false)
  c.restore()
}

export function createScene(meta, mapData = null) {
  const points = meta.points,
    bounds = trackBounds(points),
    tiles = new Map()
  const factor = WORLD * Math.cos((points[0]?.lat || 0) * DEG)
  // Translate the route to a small local coordinate system for float32 canvas paths.
  const path = points.map((p) => ({
    x: (p.x - bounds.cx) * factor,
    y: (p.y - bounds.cy) * factor,
    cut: p.cut,
    speed: p.speed,
  }))
  const scratch = {}
  let lastStyle
  function mapLayer(c, s, w, h, state) {
    const { p, m, t } = state
    const pos = p ? { x: (p.x - bounds.cx) * factor, y: (p.y - bounds.cy) * factor } : null
    const gyro = s.orientation === 'camera' && meta.hasGyro
    const power = gyro ? (s.intensity / 100) * (s.invert ? -1 : 1) : 0
    const heading = s.orientation === 'north' || !p ? 0 : p.heading
    const angle = (s.bearing - heading - power * (m.yaw + 0.37 * m.roll)) * DEG
    const tilt = Math.cos(clamp(s.tilt + power * m.pitch * 0.45, -60, 70) * DEG)
    const follow = s.follow && !!p
    const scale = follow
      ? w / s.span
      : (Math.min(
          (w * 0.69) / Math.max(28, bounds.w * factor),
          (h * 0.68) / Math.max(22, bounds.h * factor),
        ) *
          s.zoom) /
        100
    const x = follow ? pos.x : 0,
      y = follow ? pos.y : 0
    const centerY = h * (0.5 + (follow ? s.nudge / 100 : 0))
    c.save()
    c.translate(w / 2, centerY)
    c.scale(1, tilt)
    c.rotate(angle)
    c.translate(-x * scale, -y * scale)
    if (s.base === 'contours' || s.base === 'grid' || s.grid) {
      c.save()
      const dx = x * scale,
        dy = y * scale
      c.translate(dx - 420, dy - 420)
      if (s.base === 'contours') {
        const tex = texture(s.ink)
        c.globalAlpha = s.shade / 100
        const k = 420
        for (let i = -1; i <= 2; i++)
          for (let j = -1; j <= 2; j++) c.drawImage(tex, i * k - (dx % k), j * k - (dy % k), k, k)
      }
      if (s.base === 'grid' || s.grid) dots(c, 840, 840, -dx, -dy, s.ink)
      c.restore()
    }
    c.scale(scale, scale)
    if (s.base === 'vector' && mapData) {
      const styleKey = [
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
      if (styleKey !== lastStyle) {
        tiles.clear()
        lastStyle = styleKey
      }
      c.save()
      c.globalAlpha = s.shade / 100
      const labels = []
      for (const row of mapData.rows) {
        const extent = 2 ** row.z,
          size = factor / extent
        const tx = (row.x / extent - bounds.cx) * factor,
          ty = (row.y / extent - bounds.cy) * factor
        const pad = 490 / scale
        if (tx + size < x - pad || tx > x + pad || ty + size < y - pad || ty > y + pad) continue
        if (!tiles.has(row)) tiles.set(row, paintTile(row.data, s, 768))
        const image = tiles.get(row)
        c.drawImage(image.tile, tx, ty, size + 0.5 / scale, size + 0.5 / scale)
        for (const [lx, ly, title] of image.labels) labels.push([tx + lx * size, ty + ly * size, title])
      }
      const used = []
      for (const [lx, ly, title] of labels) {
        if (used.some(([u, v]) => Math.abs(u - lx) * scale < 80 && Math.abs(v - ly) * scale < 26)) continue
        used.push([lx, ly])
        c.save()
        c.translate(lx, ly)
        c.rotate(-angle)
        c.scale(1 / scale, 1 / (scale * tilt))
        c.shadowBlur = 3
        c.shadowColor = s.bg
        label(c, title, 0, 0, 12, s.ink, 550, 'center', 100)
        c.restore()
      }
      c.restore()
    }
    if (points.length) {
      const last = path.length - 1,
        full = s.trace === 'full'
      const idx = p?.index ?? lowerIndex(points, t + s.offset)
      if (s.trace === 'both' || (!p && !full))
        trace(c, path, Math.max(0, idx + 1), last, pos, false, s, scale)
      if (idx >= 0 || full)
        trace(
          c,
          path,
          s.trace === 'tail' ? Math.max(0, lowerIndex(points, t + s.offset - s.tail)) : 0,
          full ? last : idx,
          full ? null : pos,
          true,
          s,
          scale,
        )
      if (s.ends) {
        for (const [i, color] of [
          [0, s.accent],
          [last, s.future],
        ]) {
          const pt = path[i]
          circle(c, pt.x, pt.y, (s.stroke * 0.5 + 3) / scale)
          c.fillStyle = color
          c.fill()
          circle(c, pt.x, pt.y, (s.stroke * 0.32 + 1) / scale)
          c.fillStyle = s.bg
          c.fill()
        }
      }
      if (pos) {
        c.translate(pos.x, pos.y)
        c.rotate(-angle)
        c.scale(1 / scale, 1 / (scale * tilt))
        const bearing = p.heading * DEG + angle
        marker(c, s, t, Math.atan2(Math.sin(bearing), Math.cos(bearing) * tilt))
      }
    }
    c.restore()
    if (points.length && s.compass)
      compass(c, s.shape === 'circle' ? w / 2 : w - 28, s.shape === 'circle' ? 34 : 28, angle, s)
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
    if (s.stabilize && meta.hasGyro) {
      const window = (s.stabilize / 100) * 1.4
      for (const key of ['yaw', 'roll', 'pitch']) {
        let sum = m[key]
        for (let i = -4; i <= 4; i++) if (i) sum += motionAt(meta.motion, t + (i * window) / 4)[key]
        m[key] = sum / 9
      }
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
    if (map && s.base === 'vector' && mapData) {
      const fontSize = Math.max(10, w * 0.01)
      c.save()
      const text = mapData.attribution
      c.font = '500 ' + fontSize + 'px ' + font
      const tw = Math.min(w * 0.95, c.measureText(text).width + fontSize)
      const x = map.x + map.w / 2 > w * 0.5 ? 0 : w - tw
      const y = map.y + map.h / 2 > h * 0.5 ? h - fontSize * 1.55 : 0
      c.fillStyle = 'rgba(0,0,0,.72)'
      c.fillRect(x, y, tw, fontSize * 1.55)
      label(c, text, x + tw / 2, y + fontSize * 0.79, fontSize, '#fff', 500, 'center', tw - 5)
      c.restore()
    }
  }
}
