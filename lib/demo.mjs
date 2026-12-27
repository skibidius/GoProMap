import { alpineCenter } from './elevation.mjs'
import { makeTrack, geographic, DEG, WORLD } from './track.mjs'

// A fictional, time-indexed route for the built-in Alpine clip. Never used with imported footage.
export const demoRoute = [
  [-210, 105],
  [-189, 79],
  [-151, 75],
  [-126, 46],
  [-116, 11],
  [-87, 1],
  [-69, 23],
  [-71, 61],
  [-50, 78],
  [-19, 67],
  [-2, 33],
  [27, -5],
  [27, -39],
  [5, -67],
  [10, -91],
  [42, -97],
  [83, -75],
  [114, -73],
  [137, -105],
  [162, -111],
  [185, -139],
  [209, -148],
]
export function makeDemo() {
  const x = alpineCenter[0] + 0.07 / 16384,
    y = alpineCenter[1] + 0.05 / 16384,
    k = WORLD * Math.cos(47.242 * DEG)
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
    const loc = geographic(x + curve(u, 0) / k, y + curve(u, 1) / k)
    const alt =
      1436 +
      Math.sin(t * 0.68) * 12 +
      Math.sin(t * 1.1) * 7 +
      Math.sin(t / 3) * 18 +
      Math.sin(t * 2.7) * 1.6 +
      t * 3.1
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
      roll: 13 * Math.sin(t * 1.1),
      pitch: 9 * Math.cos(t * 1.55),
      heave: 0.45 * Math.sin(t * 2.15),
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
