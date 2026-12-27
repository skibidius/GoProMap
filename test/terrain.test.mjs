import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sample, elevationPlan } from '../lib/elevation.mjs'
import { makeCamera } from '../lib/camera.mjs'
import { defaults } from '../lib/style.mjs'
import { WORLD, makeTrack, trackBounds } from '../lib/track.mjs'

const points = makeTrack([
  { t: 0, lat: 0, lon: 0 },
  { t: 1, lat: 0.0001, lon: 0.0002 },
])
const bounds = trackBounds(points)
test('DEM interpolation is continuous between samples and bounded at edges', () => {
  const dem = { width: 2, height: 2, x: 0, y: 0, step: 1, heights: new Float32Array([0, 5, 10, 15]) }
  assert.equal(sample(dem, 1, 1), 7.5)
  assert.equal(sample(dem, -1, -1), 0)
  assert.ok(Math.abs(sample(dem, 3, 4) - 15) < 0.001)
  const { cols, rows, z } = elevationPlan(points, defaults)
  assert.ok(cols * rows <= 12 && z <= 14)
})
test('Vertical movement is independent of heading and can be turned off', () => {
  const camera = (motion3d, heave) =>
    makeCamera(
      { ...defaults, motion3d },
      { pitch: 0, roll: 0, yaw: 45, heave },
      300,
      170,
      null,
      0,
      bounds,
      WORLD,
      null,
    )
  const up = camera(true, 1),
    down = camera(true, -1)
  assert.equal(up.angle, 0)
  assert.ok(up.centerY > down.centerY)
  assert.equal(camera(false, 1).centerY, camera(false, -1).centerY)
  assert.ok(up.project({ x: 1, y: 5, z: 0 }).x > up.project({ x: 1, y: -5, z: 0 }).x)
})
