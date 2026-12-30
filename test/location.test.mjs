import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gpsSpans } from '../lib/track.mjs'
import { creditText, mapCredits } from '../lib/credits.mjs'
import { alignImage, imagePoint } from '../lib/camera.mjs'

test('GPS intervals clip each usable span to the video and respect gaps and synchronization', () => {
  const points = [{ t: 0 }, { t: 2 }, { t: 5, cut: true }, { t: 8 }, { t: 11, cut: true }, { t: 12 }]
  assert.deepEqual(gpsSpans(points, 10, 1), [
    [0, 1],
    [4, 7],
  ])
  assert.deepEqual(gpsSpans(points, 10, -3), [
    [3, 5],
    [8, 10],
  ])
  assert.deepEqual(gpsSpans(points, 2, 20), [])
  assert.deepEqual(gpsSpans([{ t: 1 }], 2), [])
  assert.deepEqual(gpsSpans([], 2), [])
})
test('Credits match visible layers and are available without burning them into the frame', () => {
  const s = { map: true, base: 'vector', showCredit: false, relief: true }
  const meta = { demo: true, dem: { key: 'demo' } }
  const text = creditText(s, meta, {}, true)
  assert.match(text, /openstreetmap.org\/copyright/)
  assert.match(text, /swisstopo/)
  assert.doesNotMatch(text, /anotherview/)
  assert.match(creditText(s, meta, {}), /anotherview/)
  assert.deepEqual(mapCredits({ ...s, map: false }, meta, {}), [])
  assert.deepEqual(mapCredits({ ...s, base: 'paper', relief: false }, meta, {}), [])
  assert.equal(creditText({ ...s, base: 'image', relief: false }, {}, null), '')
})
test('Two control points preserve rotation, distance and location', () => {
  const a = { x: 120, y: 91 },
    b = { x: 827, y: 306 }
  const p = { x: 0.41, y: 0.34 },
    q = { x: 0.4100034, y: 0.340011 }
  const map = alignImage(a, b, p, q)
  for (const [screen, world] of [
    [a, p],
    [b, q],
  ]) {
    const xy = imagePoint(map, world.x, world.y)
    assert.ok(Math.hypot(xy.x - screen.x, xy.y - screen.y) < 1e-6)
  }
  assert.throws(() => alignImage(a, a, p, q))
  assert.throws(() => alignImage(a, b, p, p))
})
