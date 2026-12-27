import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readIndex } from '../lib/mp4.mjs'
import { parsePacket, readTelemetry, sensorFile } from '../lib/telemetry.mjs'
import { filterGPS } from '../lib/gps.mjs'
import { openAsBlob } from 'node:fs'

function ints(...values) {
  const b = Buffer.alloc(values.length * 4)
  values.forEach((v, i) => b.writeInt32BE(v, i * 4))
  return b
}
function field(name, type, size, payload) {
  const b = Buffer.alloc(8 + Math.ceil(payload.length / 4) * 4)
  b.write(name)
  b[4] = type ? type.charCodeAt(0) : 0
  b[5] = size
  b.writeUInt16BE(payload.length / size, 6)
  payload.copy(b, 8)
  return b
}
const group = (key, ...content) => field(key, null, 1, Buffer.concat(content))
const text = (name, s) => field(name, 'c', s.length, Buffer.from(s))
function box(type, ...contents) {
  const body = Buffer.concat(contents)
  return Buffer.concat([ints(body.length + 8), Buffer.from(type), body])
}

function gps9(fix = 3) {
  const samples = Array.from({ length: 20 }, (_, i) =>
    Buffer.concat([
      ints(470000000 + i * 10, 90000000, 1027000, 1250, 130, 9125, 450000 + i * 100),
      Buffer.from([0, 160, 0, fix]),
    ]),
  )
  return group(
    'STRM',
    field('SCAL', 'l', 4, ints(1e7, 1e7, 1e3, 1e3, 1e2, 1, 1e3, 1e2, 1)),
    field('GPS9', '?', 32, Buffer.concat(samples)),
  )
}
function packet() {
  const gyro = group(
    'STRM',
    text('ORIN', 'ZxY'),
    field('SCAL', 's', 2, Buffer.from([0, 100])),
    field('GYRO', 's', 6, Buffer.from([0, 50, 0, 40, 0, 30, 0, 55, 0, 44, 0, 24])),
  )
  return group('DEVC', text('DVNM', 'Test camera'), gps9(), gyro)
}

function virtualMovie() {
  // Minimal sparse BMFF file with an extended-size mdat. No 5 GB allocation.
  const length = 5 * 1024 ** 3,
    offset = length - 2048,
    data = packet()
  const head = Buffer.alloc(16)
  head.writeUInt32BE(1)
  head.write('mdat', 4)
  head.writeBigUInt64BE(BigInt(length), 8)
  const table = box(
    'stbl',
    box('stsd', ints(0, 1), box('gpmd')),
    box('co64', ints(0, 1, Math.floor(offset / 2 ** 32), offset - 2 ** 32)),
    box('stsc', ints(0, 1, 1, 1, 1)),
    box('stsz', ints(0, 0, 1, data.length)),
    box('stts', ints(0, 1, 1, 2000)),
  )
  const moov = box(
    'moov',
    box(
      'trak',
      box(
        'mdia',
        box('hdlr', ints(0, 0), Buffer.from('meta')),
        box('mdhd', ints(0, 0, 0, 1000, 2000)),
        box('minf', table),
      ),
    ),
  )
  const reads = []
  return {
    reads,
    size: length + moov.length,
    slice(a, b) {
      reads.push(b - a)
      const src = a === 0 ? head : a === offset ? data : moov.subarray(a - length)
      return new Blob([src.subarray(0, b - a)])
    },
  }
}

test('reads co64 metadata at offsets above 4 GiB without reading media', async () => {
  const file = virtualMovie()
  const info = await readTelemetry(file)
  assert.equal(info.camera, 'Test camera')
  assert.equal(info.points.length, 20)
  assert.equal(info.points[0].alt, 1027)
  assert.equal(info.points[0].speed, 1.25)
  assert.equal(info.points.at(-1).t, 1.9)
  assert.equal(info.points[0].dop, 1.6)
  assert.equal(info.hasGyro, true)
  assert.ok(info.motion[0].yaw < 0)
  assert.ok(file.reads.reduce((sum, n) => sum + n, 0) < 4096)
})
test('CSV follows declared axis order and sign, with calibrated rates', async () => {
  const csv = await (await sensorFile(virtualMovie(), 'GYRO')).text()
  assert.match(csv, /0\.000000,-0\.4000000,0\.3000000,0\.5000000/)
  await assert.rejects(sensorFile(virtualMovie(), 'ACCL'))
})
test('GPS9 samples without a fix are excluded even when coordinates are nonzero', () => {
  const data = group('DEVC', gps9(0))
  const out = { raw: [], motion: [], gpsSamples: 0 }
  parsePacket(new DataView(data.buffer, data.byteOffset, data.length), { t: 0, dt: 2 }, out, {})
  assert.equal(out.gpsSamples, 20)
  assert.deepEqual(out.raw, [])
})
test('GPS5 with GPSF, GPSP and UTC calibration', () => {
  const data = group(
    'DEVC',
    group(
      'STRM',
      field('GPSF', 'L', 4, ints(3)),
      field('GPSP', 'S', 2, Buffer.from([0, 150])),
      text('GPSU', '250202120000.100'),
      field('GPS5', 'l', 20, ints(460000000, -90000000, 1012000, 3100, 450)),
    ),
  )
  const out = { raw: [], motion: [], gpsSamples: 0 }
  parsePacket(new DataView(data.buffer, data.byteOffset, data.length), { t: 3, dt: 1 }, out, {})
  assert.equal(out.raw[0].timestamp, Date.UTC(2025, 1, 2, 12, 0, 0, 100))
  assert.equal(out.raw[0].lon, -9)
  assert.equal(out.raw[0].speed, 3.1)
  assert.equal(out.raw[0].dop, 1.5)
})
test('sports mode rejects implausible speed, isolated fixes and extreme altitude', () => {
  const p = Array.from({ length: 50 }, (_, i) => ({
    t: i / 10,
    lat: 47,
    lon: 8 + i * 1e-6,
    speed: 2,
    alt: 950,
  }))
  p[7].speed = 201
  p[15].alt = 8500
  assert.equal(filterGPS(p).length, 48)
  assert.equal(filterGPS(p.slice(0, 10)).length, 0)
})
test('rejects invalid MP4 lengths and parses embedded sample video metadata', async () => {
  await assert.rejects(readIndex(new Blob([ints(4, 4)])), RangeError)
  const demo = await readIndex(await openAsBlob('public/alps.mp4'))
  assert.equal(demo.width, 1280)
  assert.equal(demo.height, 720)
  assert.ok(Math.abs(demo.fps - 29.97) < 0.01)
  assert.equal(demo.packets.length, 0)
})
