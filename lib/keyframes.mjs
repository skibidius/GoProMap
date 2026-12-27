import { lowerIndex, clamp } from './track.mjs'

const properties = [
  'x',
  'y',
  'size',
  'dataSize',
  'dataX',
  'dataY',
  'visibility',
  'zoom',
  'span',
  'tilt',
  'lift',
  'exaggeration',
  'sun',
  'bearing',
  'nudge',
]
export function styleAt(s, t) {
  const keys = s.keys
  if (!keys?.length) return s
  const i = lowerIndex(keys, t)
  const left = keys[Math.max(0, i)],
    right = keys[i + 1]
  if (!right || left === right) return { ...s, ...left.values }
  const u = clamp((t - left.t) / (right.t - left.t), 0, 1)
  const p = s.ease === 'step' ? 0 : s.ease === 'linear' ? u : u * u * (3 - 2 * u)
  const frame = { ...s }
  for (const k of properties) frame[k] = left.values[k] + (right.values[k] - left.values[k]) * p
  return frame
}
export function keyAt(keys, t) {
  return keys?.findIndex((k) => Math.abs(k.t - t) < 0.04) ?? -1
}
export function updateKey(s, t, patch = {}, force = false) {
  if (!force && (!s.keys?.length || !Object.keys(patch).some((k) => properties.includes(k)))) return patch
  const at = { ...styleAt(s, t), ...patch }
  const index = keyAt(s.keys, t)
  const keys = [...(s.keys || [])]
  const point = {
    t: index >= 0 ? keys[index].t : t,
    values: Object.fromEntries(properties.map((k) => [k, at[k]])),
  }
  if (index >= 0) keys[index] = point
  else keys.push(point)
  keys.sort((a, b) => a.t - b.t)
  return { ...patch, keys }
}
