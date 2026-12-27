import { fourCC, readIndex, readPackets } from './mp4.mjs'
import { filterGPS } from './gps.mjs'
import { DEG, clamp } from './track.mjs'

const readers = {
  s: ['getInt16', 2],
  S: ['getUint16', 2],
  l: ['getInt32', 4],
  L: ['getUint32', 4],
  b: ['getInt8', 1],
  B: ['getUint8', 1],
  f: ['getFloat32', 4],
  d: ['getFloat64', 8],
}

function* fields(v, start = 0, end = v.byteLength) {
  for (let i = start; i + 8 <= end;) {
    const key = fourCC(v, i),
      type = String.fromCharCode(v.getUint8(i + 4)),
      size = v.getUint8(i + 5),
      count = v.getUint16(i + 6)
    const offset = i + 8,
      limit = offset + size * count
    if (limit > end) return
    if (size && count) yield { key, type, count, size, offset, limit }
    i = (limit + 3) & ~3
  }
}

function numbers(v, field) {
  const type = readers[field.type]
  const a = []
  if (type)
    for (let i = field.offset; i + type[1] <= field.limit && a.length < 16; i += type[1])
      a.push(v[type[0]](i))
  return a
}

function gps(v, field, scales, info, packet, out) {
  const modern = field.key === 'GPS9'
  if (field.size < (modern ? 32 : 20)) return
  const defaults = [1e7, 1e7, 1e3, 1e3, 1e2, 1, 1e3, 1e2, 1]
  for (let i = 0; i < field.count; i++) {
    const pos = field.offset + i * field.size
    const value = (j) =>
      (j < 7 ? v.getInt32(pos + 4 * j) : v.getUint16(pos + 28 + (j - 7) * 2)) / (scales[j] || defaults[j])
    const fix = modern ? value(8) : (info.fix ?? 3)
    const dop = modern ? value(7) : info.dop
    out.gpsSamples++
    if (fix < 2 || dop > 12 || (value(0) === 0 && value(1) === 0)) continue
    const timestamp = modern
      ? Date.UTC(2000, 0, 1) + (value(5) * 86400 + value(6)) * 1000
      : info.utc + ((i * packet.dt) / field.count) * 1000
    out.raw.push({
      t: packet.t + (i * packet.dt) / field.count,
      lat: value(0),
      lon: value(1),
      alt: fix >= 3 ? value(2) : null,
      speed: value(3),
      fix,
      dop,
      timestamp: Number.isFinite(timestamp) ? timestamp : null,
    })
  }
}

function movement(v, streams, packet, out, state) {
  const gyro = streams.GYRO,
    gravity = streams.GRAV,
    accel = streams.ACCL
  if (!gyro && !gravity && !accel) return
  const axis = (stream, i, code) => {
    if (!stream) return 0
    const { field, scale, axes } = stream
    const j = axes.toUpperCase().indexOf(code)
    if (j < 0 || field.type !== 's' || field.size < 2 * (j + 1)) return 0
    return (
      (v.getInt16(field.offset + i * field.size + 2 * j) / (scale[j] || scale[0] || 1)) *
      (axes[j] === code ? 1 : -1)
    )
  }
  state.velocity ??= 0
  state.displacement ??= 0
  state.bias ??= 1
  const n = gyro?.field.count || gravity?.field.count || accel.field.count
  const dt = packet.dt / n
  if (gyro) out.hasGyro = true
  if (accel) out.hasAccel = true
  for (let i = 0; i < n; i++) {
    const t = packet.t + dt * i
    // Leaky integration suppresses bias. GPS supplies the long-term heading.
    state.yaw = state.yaw * Math.exp(-dt / 0.85) - (axis(gyro, i, 'Y') * dt) / DEG
    state.pitch = state.pitch * Math.exp(-dt / 0.55) + (axis(gyro, i, 'X') * dt) / DEG
    state.roll = state.roll * Math.exp(-dt / 1.1) + (axis(gyro, i, 'Z') * dt) / DEG
    if (gravity) {
      const j = Math.floor((i * gravity.field.count) / n)
      const lean = Math.atan2(axis(gravity, j, 'X'), axis(gravity, j, 'Y')) / DEG
      if (Math.abs(lean) < 85) state.roll += (lean - state.roll) * (1 - Math.exp(-dt * 2))
    }
    if (accel) {
      const j = Math.floor((i * accel.field.count) / n)
      const g = Math.hypot(axis(accel, j, 'X'), axis(accel, j, 'Y'), axis(accel, j, 'Z')) / 9.80665
      state.g += (g - state.g) * (1 - Math.exp(-dt * 12))
      // Estimate short-term vertical motion using acceleration along the gravity axis.
      // A damped spring removes DC bias and prevents double-integration drift.
      let upward = g
      if (gravity) {
        const index = Math.floor((i * gravity.field.count) / n)
        // GRAV is expressed in camera display axes, where Y points up.
        upward =
          (axis(accel, j, 'X') * axis(gravity, index, 'X') +
            axis(accel, j, 'Z') * axis(gravity, index, 'Y') +
            axis(accel, j, 'Y') * axis(gravity, index, 'Z')) /
          9.80665
      }
      state.bias += (upward - state.bias) * (1 - Math.exp(-dt * 1.5))
      const step = Math.min(dt, 0.035)
      const acceleration = clamp((upward - state.bias) * 9.80665, -18, 18)
      state.velocity += (acceleration - 6 * state.velocity - 25 * state.displacement) * step
      state.displacement += state.velocity * step
    }
    if (t - state.last >= 1 / 35) {
      out.motion.push({
        t,
        yaw: clamp(state.yaw, -65, 65),
        pitch: clamp(state.pitch, -45, 45),
        roll: clamp(state.roll, -65, 65),
        g: state.g,
        heave: clamp(state.displacement * 5.5, -1, 1),
      })
      state.last = t
    }
  }
}

export function parsePacket(v, packet, out, state) {
  const streams = {}
  for (const device of fields(v)) {
    if (device.key !== 'DEVC') continue
    for (const stream of fields(v, device.offset, device.limit)) {
      if (stream.key === 'DVNM')
        out.camera = fourCC(v, stream.offset, stream.limit - stream.offset).split('\0')[0]
      if (stream.key !== 'STRM') continue
      let scale = [],
        axes = 'ZXY'
      const info = {}
      for (const field of fields(v, stream.offset, stream.limit)) {
        const { key, offset } = field
        if (key === 'SCAL') scale = numbers(v, field)
        else if (key === 'ORIN') axes = fourCC(v, offset, field.size * field.count)
        else if (key === 'GPSF') info.fix = numbers(v, field)[0]
        else if (key === 'GPSP') info.dop = numbers(v, field)[0] / 100
        else if (key === 'GPSU' && field.limit - offset >= 16) {
          const s = fourCC(v, offset, 16)
          info.utc = Date.UTC(
            2000 + Number(s.slice(0, 2)),
            Number(s.slice(2, 4)) - 1,
            +s.slice(4, 6),
            +s.slice(6, 8),
            +s.slice(8, 10),
            +s.slice(10, 12),
            +s.slice(13, 16),
          )
        } else if (key === 'GPS9' || key === 'GPS5') gps(v, field, scale, info, packet, out)
        else if (key === 'GYRO' || key === 'GRAV' || key === 'ACCL')
          streams[key] = { field, scale, axes: key === 'GRAV' ? 'XYZ' : axes }
      }
    }
  }
  movement(v, streams, packet, out, state)
}

export async function readTelemetry(file, progress) {
  const { packets, ...meta } = await readIndex(file)
  const state = { last: -1, yaw: 0, roll: 0, pitch: 0, g: 1 }
  const result = { ...meta, raw: [], motion: [], hasGyro: false, hasAccel: false, gpsSamples: 0, camera: '' }
  await readPackets(file, packets, (v, p) => parsePacket(v, p, result, state), progress)
  const { raw, ...rest } = result
  return { ...rest, raw, points: filterGPS(raw) }
}

// Raw, calibrated sensor samples in camera coordinates. The visual overlay uses
// the filtered, lower-frequency motion array instead.
export async function sensorFile(file, key) {
  const { packets } = await readIndex(file)
  const unit = key === 'GYRO' ? 'rad_s' : 'm_s2'
  const chunks = ['seconds,x_' + unit + ',y_' + unit + ',z_' + unit + '\n']
  await readPackets(file, packets, (view, packet) => {
    for (const device of fields(view)) {
      if (device.key !== 'DEVC') continue
      for (const stream of fields(view, device.offset, device.limit)) {
        if (stream.key !== 'STRM') continue
        let axes = 'ZXY',
          scale = [1]
        for (const field of fields(view, stream.offset, stream.limit)) {
          if (field.key === 'SCAL') scale = numbers(view, field)
          if (field.key === 'ORIN') axes = fourCC(view, field.offset, field.limit - field.offset)
          if (field.key !== key || field.type !== 's' || field.size < 6) continue
          const order = ['X', 'Y', 'Z'].map((k) => axes.toUpperCase().indexOf(k))
          if (order.some((i) => i < 0 || i > 2)) continue
          let csv = ''
          for (let i = 0; i < field.count; i++) {
            const start = field.offset + i * field.size
            const row = order.map((j) =>
              (
                (view.getInt16(start + j * 2) / (scale[j] || scale[0] || 1)) *
                (axes[j] === axes[j].toUpperCase() ? 1 : -1)
              ).toFixed(7),
            )
            csv += (packet.t + (packet.dt * i) / field.count).toFixed(6) + ',' + row.join(',') + '\n'
          }
          chunks.push(csv)
        }
      }
    }
  })
  if (chunks.length === 1) throw Error('Для этого датчика нет доступных исходных измерений')
  return new Blob(chunks, { type: 'text/csv' })
}
