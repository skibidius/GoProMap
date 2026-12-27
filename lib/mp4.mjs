// ISO BMFF sample tables. Only read the index and explicitly referenced GPMF samples.
const decoder = new TextDecoder()
export const fourCC = (v, i, size = 4) => decoder.decode(new Uint8Array(v.buffer, v.byteOffset + i, size))
const uint64 = (v, i) => Number(v.getBigUint64(i))
const bytes = async (file, start, end) => new DataView(await file.slice(start, end).arrayBuffer())

function box(v, i, end) {
  const size = v.getUint32(i)
  const length = size === 1 ? uint64(v, i + 8) : size || end - i
  const head = size === 1 ? 16 : 8
  if (length < head || i + length > end) throw new RangeError('Повреждён индекс MP4')
  return { type: fourCC(v, i + 4), start: i + head, end: i + length }
}

function* children(v, parent) {
  for (let i = parent.start; i <= parent.end - 8;) {
    const item = box(v, i, parent.end)
    yield item
    i = item.end
  }
}
function find(v, parent, ...path) {
  for (const type of path) {
    if (!parent) return
    parent = Array.from(children(v, parent)).find((b) => b.type === type)
  }
  return parent
}

function* samples(v, stbl, scale, fileSize) {
  const stco = find(v, stbl, 'stco')
  const offsets = stco || find(v, stbl, 'co64')
  const chunks = find(v, stbl, 'stsc')
  const sizes = find(v, stbl, 'stsz')
  const times = find(v, stbl, 'stts')
  if (!offsets || !chunks || !sizes || !times || !scale) return
  const entries = v.getUint32(chunks.start + 4)
  const n = v.getUint32(sizes.start + 8)
  const constant = v.getUint32(sizes.start + 4)
  const count = v.getUint32(offsets.start + 4)
  if (n > 500000 || count > 500000) throw new RangeError('Слишком много блоков телеметрии')
  let chunk = 0,
    index = 0,
    time = 0,
    until = 0,
    delta = 0,
    timeEntry = times.start + 8
  for (let c = 0; c < count && index < n; c++) {
    while (chunk + 1 < entries && v.getUint32(chunks.start + 8 + (chunk + 1) * 12) <= c + 1) chunk++
    const perChunk = v.getUint32(chunks.start + 12 + chunk * 12)
    let offset = stco ? v.getUint32(offsets.start + 8 + c * 4) : uint64(v, offsets.start + 8 + c * 8)
    for (let j = 0; j < perChunk && index < n; j++, index++) {
      if (index >= until) {
        if (timeEntry + 8 > times.end) return
        until += v.getUint32(timeEntry)
        delta = v.getUint32(timeEntry + 4)
        timeEntry += 8
      }
      const size = constant || v.getUint32(sizes.start + 12 + index * 4)
      if (offset + size > fileSize || size > 8388608) throw new RangeError('Неверный размер блока GPMF')
      if (size && delta) yield { offset, size, t: time / scale, dt: delta / scale }
      time += delta
      offset += size
    }
  }
}

export async function readIndex(file) {
  const info = { packets: [], duration: 0, width: 0, height: 0, fps: 0, codec: '', hasAudio: false }
  let moov
  for (let i = 0, n = 0; i + 8 <= file.size && n++ < 4096;) {
    const header = await bytes(file, i, i + 16)
    const b = box(header, 0, file.size - i)
    if (b.type === 'moov') {
      if (b.end - b.start > 128 * 1024 * 1024) throw new RangeError('Индекс MP4 слишком большой')
      moov = await bytes(file, i + b.start, i + b.end)
      break
    }
    i += b.end
  }
  if (!moov) return info
  const v = moov
  for (const track of children(v, { start: 0, end: v.byteLength })) {
    if (track.type !== 'trak') continue
    const media = find(v, track, 'mdia')
    const stbl = find(v, media, 'minf', 'stbl')
    const mdhd = find(v, media, 'mdhd')
    const stsd = find(v, stbl, 'stsd')
    const handler = find(v, media, 'hdlr')
    if (!mdhd || !stsd || !handler || stsd.end - stsd.start < 16) continue
    const type = fourCC(v, handler.start + 8)
    const codec = fourCC(v, stsd.start + 12)
    const wide = v.getUint8(mdhd.start) === 1
    const scalePos = mdhd.start + (wide ? 20 : 12)
    const scale = v.getUint32(scalePos)
    const length = wide ? uint64(v, scalePos + 4) : v.getUint32(scalePos + 4)
    if (type === 'vide' && !info.width && scale && length) {
      const sizes = find(v, stbl, 'stsz')
      info.duration = length / scale
      info.codec = codec
      info.width = v.getUint16(stsd.start + 40)
      info.height = v.getUint16(stsd.start + 42)
      if (sizes) info.fps = v.getUint32(sizes.start + 8) / info.duration
    } else if (type === 'soun') info.hasAudio = true
    if (codec === 'gpmd') info.packets = [...samples(v, stbl, scale, file.size)]
  }
  return info
}

export async function readPackets(file, packets, consume, progress) {
  // A small bounded window amortises File.slice IPC without touching the HEVC bitstream.
  for (let i = 0; i < packets.length; i += 12) {
    const group = packets.slice(i, i + 12)
    const views = await Promise.all(group.map((p) => bytes(file, p.offset, p.offset + p.size)))
    group.forEach((p, j) => consume(views[j], p))
    progress?.(Math.min(1, (i + group.length) / packets.length))
  }
}
