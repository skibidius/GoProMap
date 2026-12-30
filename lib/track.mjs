export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const DEG = Math.PI / 180
export const WORLD = 40075016.68557849
export const wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180

export function mercator(lat, lon) {
  return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(clamp(lat, -85.0511, 85.0511) * DEG)) / Math.PI) / 2]
}
export function geographic(x, y) {
  return { lon: wrap(x * 360 - 180), lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / DEG }
}
export function metres(a, b) {
  const x = wrap(b.lon - a.lon) * Math.cos(((a.lat + b.lat) * DEG) / 2)
  return (Math.hypot(x, b.lat - a.lat) * WORLD) / 360
}

export function lowerIndex(points, t) {
  let lo = 0,
    hi = points.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (points[mid].t <= t) lo = mid + 1
    else hi = mid
  }
  return lo - 1
}

// Distances and interpolation never cross a missing-signal segment.
export function makeTrack(raw, { gap = 3, smooth = true } = {}) {
  const pts = []
  let prev
  for (const p of raw) {
    if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && Number.isFinite(p.t))) continue
    const dt = prev ? p.t - prev.t : Infinity
    if (dt <= 0) continue
    if (smooth && prev && !p.cut && dt <= gap && metres(prev, p) > Math.max(14, dt * 370)) continue
    let [x, y] = mercator(p.lat, p.lon)
    if (prev) x += Math.round(prev.x - x)
    const cut = !prev || dt > gap || !!p.cut
    prev = { ...p, x, y, cut, segment: (prev?.segment || 0) + +cut }
    pts.push(prev)
  }
  if (pts.length < 2) return []
  const factor = WORLD * Math.cos(pts[0].lat * DEG)
  // Smooth device jitter, keeping GPS coordinates separately for GPX export.
  if (smooth) {
    const old = pts.map((p) => [p.x, p.y])
    for (let i = 0; i < pts.length; i++) {
      let x = 0,
        y = 0,
        w = 0
      for (let j = Math.max(i - 6, 0); j <= Math.min(i + 6, pts.length - 1); j++) {
        const k = Math.max(0, 1 - Math.abs(pts[i].t - pts[j].t) / 0.65)
        if (pts[i].segment !== pts[j].segment || !k) continue
        x += k * old[j][0]
        y += k * old[j][1]
        w += k
      }
      pts[i].x = x / w
      pts[i].y = y / w
    }
  }
  let distance = 0,
    heading = 0,
    movingTime = 0
  for (const [i, p] of pts.entries()) {
    let a = i,
      b = i
    while (a > 0 && !pts[a].cut && p.t - pts[a].t < 0.7 && i - a < 30) a--
    while (b + 1 < pts.length && !pts[b + 1].cut && pts[b].t - p.t < 0.7 && b - i < 30) b++
    const dx = (pts[b].x - pts[a].x) * factor,
      dy = (pts[a].y - pts[b].y) * factor
    const length = Math.hypot(dx, dy)
    const fallbackSpeed = length / Math.max(0.001, pts[b].t - pts[a].t)
    if (p.speed == null || !Number.isFinite(p.speed) || p.speed < 0 || p.speed > 350) p.speed = fallbackSpeed
    if (!p.cut) {
      const dt = p.t - pts[i - 1].t
      movingTime += dt
      // Prefer 2D ground speed when available, especially with a weak fix.
      if (smooth && p.speed >= 0) distance += dt * (p.speed + pts[i - 1].speed) * 0.5
      else distance += metres(pts[i - 1], p)
    }
    if (length > 0.3 && (p.speed > 0.4 || p.cut)) {
      const bearing = Math.atan2(dx, dy) / DEG
      heading += wrap(bearing - heading) * (p.cut || !smooth ? 1 : 1 - Math.exp(-(p.t - pts[i - 1].t) * 3.3))
    }
    p.heading = heading
    p.distance = distance
    p.coverage = movingTime
  }
  return pts
}

export function positionAt(points, t) {
  if (!points.length || t < points[0].t - 0.1 || t > points.at(-1).t + 0.25) return null
  const i = Math.max(0, lowerIndex(points, t))
  const a = points[i],
    b = points[i + 1]
  if (b?.cut && t - a.t > 0.2) return null
  const f = !b || b.cut ? 0 : clamp((t - a.t) / (b.t - a.t), 0, 1)
  const mix = (k) => (a[k] == null ? null : !f || b[k] == null ? a[k] : a[k] + (b[k] - a[k]) * f)
  return {
    index: i,
    x: mix('x'),
    y: mix('y'),
    speed: mix('speed'),
    alt: mix('alt'),
    heading: mix('heading'),
    distance: mix('distance'),
    timestamp: mix('timestamp'),
    dop: a.dop,
    fix: a.fix,
  }
}

export function motionAt(motion, t) {
  if (!motion?.length) return { yaw: 0, roll: 0, pitch: 0, heave: 0, g: 0 }
  const i = Math.max(0, lowerIndex(motion, t)),
    a = motion[i],
    b = motion[i + 1]
  const f = b ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0
  const mix = (k) => (b ? a[k] + (b[k] - a[k]) * f : a[k])
  return { yaw: mix('yaw'), roll: mix('roll'), pitch: mix('pitch'), heave: mix('heave') || 0, g: mix('g') }
}

export function trackBounds(points) {
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity
  for (const p of points) {
    x0 = Math.min(x0, p.x)
    x1 = Math.max(x1, p.x)
    y0 = Math.min(y0, p.y)
    y1 = Math.max(y1, p.y)
  }
  return points.length
    ? { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }
    : { cx: 0.5, cy: 0.5, w: 0, h: 0 }
}

export function timedRoute(raw, duration, fit = false) {
  if (raw.length < 2) throw Error('Нужно хотя бы две точки маршрута')
  const timed = raw.every(
    (p, i) => Number.isFinite(p.timestamp) && (!i || p.timestamp >= raw[i - 1].timestamp),
  )
  let total = 0
  const track = raw.map((p, i) => {
    if (timed) total = (p.timestamp - raw[0].timestamp) / 1000
    else if (i) total += metres(raw[i - 1], p)
    return { ...p, t: total }
  })
  if (total <= 0 || !Number.isFinite(total)) throw Error('Маршрут не содержит движения или времени')
  if (fit || !timed)
    track.forEach((p) => {
      p.t *= duration / total
      p.speed = null
    })
  return makeTrack(track, { gap: Infinity, smooth: false })
}

// Use the same time origin and discontinuities as positionAt(). Intersect
// with the video only after applying the user's track offset.
export function gpsSpans(points, duration, offset = 0) {
  const spans = []
  let start
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (!i || p.cut) start = Math.max(0, p.t - offset)
    if (i === points.length - 1 || points[i + 1].cut) {
      const end = Math.min(duration, p.t - offset)
      if (end - start >= 0.1) spans.push([start, end])
    }
  }
  return spans
}
