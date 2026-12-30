import { makeTrack, geographic } from './track.mjs'
import { attribution } from './maps.mjs'

// A fictional, time-indexed ride near Goldswil on public map data.
// These points never substitute for a recording without a fix.
export const demoRoute = [
  [178, 376],
  [197, 375],
  [213, 368],
  [220, 355],
  [226, 347],
  [241, 356],
  [254, 352],
  [271, 344],
  [281, 346],
  [291, 361],
  [303, 363],
  [310, 348],
  [314, 335],
  [305, 325],
  [292, 313],
  [284, 295],
  [290, 285],
  [308, 278],
  [329, 270],
  [345, 266],
  [358, 268],
  [364, 281],
  [374, 292],
  [390, 289],
  [406, 278],
  [414, 264],
  [412, 251],
  [432, 243],
  [451, 236],
  [465, 230],
  [480, 214],
  [495, 198],
]
export async function demoMap(signal) {
  const blocks = [
    [8550, 5782],
    [8551, 5782],
    [8550, 5783],
    [8551, 5783],
  ]
  const rows = await Promise.all(
    blocks.map(async ([x, y]) => {
      const url = import.meta.env.BASE_URL + 'bern/bern-' + x + '-' + y + '.pbf'
      const response = await fetch(url, { signal })
      if (!response.ok) throw Error('Карта демо недоступна')
      return { x, y, z: 14, data: await response.arrayBuffer() }
    }),
  )
  return { key: 'demo', rows, attribution }
}
export function makeDemo() {
  const duration = 25,
    raw = [],
    motion = []
  const curve = (u, index) => {
    const step = u * (demoRoute.length - 1)
    const i = Math.floor(step),
      t = step - i
    const a = demoRoute[Math.max(0, i - 1)][index],
      b = demoRoute[i][index]
    const c = demoRoute[Math.min(i + 1, demoRoute.length - 1)][index],
      d = demoRoute[Math.min(i + 2, demoRoute.length - 1)][index]
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  }
  for (let i = 0; i <= duration * 20; i++) {
    const t = i / 20,
      u = t / duration
    const loc = geographic((4275 + curve(u, 0) / 768) / 8192, (2891 + curve(u, 1) / 768) / 8192)
    const alt =
      575 +
      Math.sin(t * 0.68) * 4 +
      Math.sin(t * 1.1) * 2 +
      Math.sin(t / 3) * 6 +
      Math.sin(t * 2.7) * 1.6 +
      t * 1.8
    raw.push({
      ...loc,
      alt,
      t,
      speed:
        14.5 +
        3.1 * Math.sin(t * 0.91) -
        2.4 * Math.cos(t * 1.55) +
        1.4 * Math.sin(t * 3.3) +
        0.4 * Math.sin(t * 6.8),
    })
    motion.push({
      t,
      yaw: 16 * Math.sin(t * 1.8),
      roll: 7 * Math.sin(t * 1.1),
      pitch: 5 * Math.cos(t * 1.55),
      heave: 0.22 * Math.sin(t * 2.15),
      g: 1 + 0.16 * Math.sin(t * 2),
    })
  }
  return {
    points: makeTrack(raw, { smooth: false }),
    motion,
    duration,
    fps: 30000 / 1001,
    width: 1280,
    height: 720,
    camera: 'Демонстрация',
    hasGyro: true,
    hasAccel: true,
    demo: true,
    codec: 'avc1',
    hasAudio: false,
    name: 'Swiss Alps.mp4',
  }
}
