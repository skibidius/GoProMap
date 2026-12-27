import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeDemo } from '../lib/demo.mjs'
import { makeTrack, geographic, mercator, positionAt, trackBounds, timedRoute } from '../lib/track.mjs'
import { defaults, readStyle } from '../lib/style.mjs'
import { layout } from '../lib/overlay.mjs'
import { tilePlan } from '../lib/maps.mjs'
import { styleAt, updateKey } from '../lib/keyframes.mjs'
import { trackFile } from '../lib/files.mjs'

test('interpolates positions in valid segments only', () => {
  const track = makeTrack([0, 1, 7, 8].map((t) => ({ t, lat: 40, lon: -1 + t * 0.00001, speed: 2, alt: t })))
  assert.equal(positionAt(track, 4), null)
  assert.equal(positionAt(track, 7.5).alt, 7.5)
  assert.equal(track.at(-1).coverage, 2)
  assert.equal(track.at(-1).distance, 4)
  assert.equal(positionAt(track, -1), null)
  assert.equal(positionAt(track, 10), null)
})
test('projection round trips and does not wrap across an ocean at the date line', () => {
  const p = geographic(...mercator(-54.5, 179.6))
  assert.ok(Math.abs(p.lat + 54.5) < 1e-8)
  const track = makeTrack(
    [
      { t: 1, lat: 0, lon: 179.999 },
      { t: 2, lat: 0, lon: -179.999 },
    ],
    { smooth: false },
  )
  assert.ok(trackBounds(track).w < 0.00001)
  assert.ok(track.at(-1).distance > 200 && track.at(-1).distance < 230)
})
test('GPX timing and resampling use the appropriate source of time', async () => {
  const route = timedRoute(
    [
      { lat: 40, lon: 7 },
      { lat: 40.001, lon: 7 },
      { lat: 40.004, lon: 7 },
    ],
    40,
  )
  assert.ok(Math.abs(route[1].t - 10) < 0.001)
  const timed = timedRoute(
    route.map((p, i) => ({ ...p, timestamp: 1000 + 1000 * i })),
    40,
  )
  assert.equal(timed[1].t, 1)
  assert.equal(timedRoute(timed, 40, true)[1].t, 20)
  const gpx = await trackFile(timed, 'gpx').text()
  assert.ok(gpx.includes('1970-01-01T00:00:02.000Z'))
  assert.ok((await trackFile(timed, 'csv').text()).startsWith('seconds,latitude,longitude'))
})
test('markup and invalid numeric preset fields are discarded', () => {
  const s = readStyle({
    size: Infinity,
    shape: 'star',
    accent: 'url(fake)',
    metrics: ['speed', 'time', 'not real', 'speed'],
    zoom: -80,
  })
  assert.equal(s.size, defaults.size)
  assert.equal(s.shape, 'rect')
  assert.deepEqual(s.metrics, ['speed', 'time'])
  assert.equal(s.accent, defaults.accent)
  assert.equal(s.zoom, 25)
})
test('overlay fits landscape, vertical and square formats at the extremes', () => {
  for (const [w, h] of [
    [5312, 2988],
    [1080, 1920],
    [1080, 1080],
  ])
    for (const shape of ['circle', 'wide', 'rect', 'square']) {
      for (const box of Object.values(
        layout(w, h, { ...defaults, shape, x: 100, y: 100, dataSize: 220, size: 75, dataMode: 'separate' }),
      )) {
        if (box?.w) {
          assert.ok(box.x >= 0 && box.x + box.w <= w + 0.01)
          assert.ok(box.y >= 0 && box.y + box.h <= h + 0.01)
        }
      }
    }
})
test('map requests are bounded and use one vector zoom level', () => {
  const plan = tilePlan(makeDemo().points, defaults)
  assert.ok(plan.list.length <= 20)
  assert.ok(plan.list.length > 0)
  assert.equal(new Set(plan.list.map((t) => t.z)).size, 1)
})
test('keyframes interpolate, replace nearby edits and leave static fields alone', () => {
  let s = { ...defaults, ...updateKey(defaults, 2, { size: 20 }, true) }
  s = { ...s, ...updateKey(s, 4, { size: 40 }) }
  assert.equal(styleAt(s, 1).size, 20)
  assert.equal(styleAt(s, 3).size, 30)
  assert.equal(styleAt(s, 6).size, 40)
  assert.equal(styleAt({ ...s, ease: 'step' }, 3).size, 20)
  assert.equal(updateKey(s, 4.01, { size: 42 }).keys.length, 2)
  assert.deepEqual(updateKey(s, 3, { accent: '#eeeeee' }), { accent: '#eeeeee' })
})
