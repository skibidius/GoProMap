import { clamp, DEG, lowerIndex } from './track.mjs'
import { sample } from './elevation.mjs'

// The renderer and the geographic overlays share this perspective camera. All
// camera-space distances are in units of the 300-wide card, independent of DPI.
export function makeCamera(s, m, w, h, pos, heading, bounds, factor, dem) {
  const follow = s.follow && !!pos
  const sensitivity = s.invert ? -1 : 1
  const yaw = s.orientation === 'camera' ? (m.yaw * sensitivity * s.intensity) / 100 : 0
  const angle = (s.bearing - (s.orientation === 'north' || !pos ? 0 : heading) - yaw) * DEG
  const motion = s.view3d && s.motion3d ? sensitivity : 0
  const pitch = s.view3d ? clamp(s.tilt + (motion * m.pitch * s.pitchGain) / 100, 0, 72) * DEG : 0
  const bank = clamp((-m.roll * motion * s.bank) / 100, -27, 27) * DEG
  const heave = clamp(((m.heave * 0.19 + m.pitch * 0.0055) * motion * s.vertical) / 100, -0.26, 0.26)
  const baseScale = follow
    ? w / s.span
    : (Math.min(
        (w * (dem ? 0.655 : 0.68)) / Math.max(28, bounds.w * factor),
        (h * (s.view3d ? 0.72 : 0.68)) / Math.max(22, bounds.h * factor),
      ) *
        s.zoom) /
      100
  const scale = baseScale * (1 - heave * 0.5)
  const x = follow ? pos.x : 0,
    y = follow ? pos.y : 0
  const cx = bounds.cx + x / factor,
    cy = bounds.cy + y / factor
  const origin = sample(dem, cx, cy)
  const centerY = h * (0.5 + (follow ? s.nudge / 100 : 0) + (s.view3d ? s.lift / 100 - 0.038 : 0) + heave)
  const ca = Math.cos(angle),
    sa = Math.sin(angle)
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch)
  const cb = Math.cos(bank),
    sb = Math.sin(bank)
  const strength = s.exaggeration / 100
  const focal = s.view3d ? 1 / 375 : 0
  const limit = w * 0.34
  function screen(rx, depth, alt) {
    const z = dem ? limit * Math.tanh(((alt - origin) * scale * strength) / limit) : 0
    const den = 1 - (depth * sp + z * cp) * focal
    const k = 1 / Math.max(0.03, den)
    const sy = depth * cp - z * sp
    return { x: w / 2 + (rx * cb - sy * sb) * k, y: centerY + (rx * sb + sy * cb) * k, behind: den < 0.03 }
  }
  function project(p) {
    const dx = (p.x - x) * scale,
      dy = (p.y - y) * scale
    const point = screen(ca * dx - sa * dy, sa * dx + ca * dy, p.z)
    point.speed = p.speed
    point.t = p.t
    point.cut = p.cut
    return point
  }
  return {
    x,
    y,
    cx,
    cy,
    origin,
    w,
    h,
    scale,
    factor,
    angle,
    centerY,
    ca,
    sa,
    cp,
    sp,
    cb,
    sb,
    bank,
    strength,
    focal,
    limit,
    project,
    screen,
  }
}

// Retain segment boundaries. Sparse GPX paths need extra vertices so that a
// long straight segment follows a ridge instead of crossing it in mid-air.
export function localRoute(points, bounds, factor, dem) {
  const path = []
  const stride = Math.max(1, Math.ceil(points.length / 4200))
  const step = Math.max(2, (Math.max(bounds.w, bounds.h) * factor) / 260)
  function add(x, y, t, speed, cut) {
    path.push({
      x: (x - bounds.cx) * factor,
      y: (y - bounds.cy) * factor,
      z: sample(dem, x, y),
      t,
      speed,
      cut,
    })
  }
  let prev
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (i % stride && !p.cut && points[i + 1] && !points[i + 1].cut) continue
    if (dem && prev && !p.cut && path.length < 6400) {
      const count = Math.min(260, Math.ceil((Math.hypot(p.x - prev.x, p.y - prev.y) * factor) / step))
      for (let j = 1; j < count; j++) {
        const f = j / count
        add(
          prev.x + (p.x - prev.x) * f,
          prev.y + (p.y - prev.y) * f,
          prev.t + (p.t - prev.t) * f,
          prev.speed + (p.speed - prev.speed) * f,
          false,
        )
      }
    }
    add(p.x, p.y, p.t, p.speed, p.cut)
    prev = p
  }
  return path
}

export function projectRoute(path, view, s, t) {
  const first = s.trace === 'tail' ? Math.max(0, lowerIndex(path, t - s.tail)) : 0
  const index = lowerIndex(path, t)
  const last = s.trace === 'both' || s.trace === 'full' ? path.length - 1 : index
  const out = []
  let prev
  for (let i = first; i <= last; i++) {
    const p = view.project(path[i])
    if (prev?.behind || p.behind) p.cut = true
    out.push(p)
    prev = p
  }
  return { points: out, index: index - first }
}

export function alignImage(p1, p2, g1, g2) {
  const u = p2.x - p1.x,
    v = p2.y - p1.y,
    den = u * u + v * v
  const dx = g2.x - g1.x,
    dy = g2.y - g1.y
  if (den < 4 || Math.hypot(dx, dy) < 1e-10) throw Error('Выберите две разные точки на схеме и на маршруте.')
  const a = (dx * u + dy * v) / den,
    b = (dy * u - dx * v) / den
  return { a, b, x: g1.x - a * p1.x + b * p1.y, y: g1.y - b * p1.x - a * p1.y }
}
export function imagePoint(atlas, x, y) {
  const dx = x - atlas.x,
    dy = y - atlas.y,
    { a, b } = atlas,
    k = 1 / (a * a + b * b)
  return { x: (dx * a + dy * b) * k, y: (dy * a - dx * b) * k }
}
