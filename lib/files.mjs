export function save(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 120000)
}
export const basename = (name) =>
  Array.from(name)
    .filter((c) => c.charCodeAt(0) >= 32)
    .join('')
    .replace(/\.[^.]*$/, '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .slice(0, 100) || 'GoProMap'
export function readGPX(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('Не удалось прочитать GPX')
  let elements = doc.getElementsByTagNameNS('*', 'trkpt')
  if (!elements.length) elements = doc.getElementsByTagNameNS('*', 'rtept')
  if (elements.length > 250000) throw Error('Слишком много точек. Выберите трек до 250 000 точек.')
  const raw = []
  let segment
  for (const el of elements) {
    const get = (key) => el.getElementsByTagNameNS('*', key)[0]?.textContent
    if (!el.hasAttribute('lat') || !el.hasAttribute('lon')) continue
    const lat = +el.getAttribute('lat'),
      lon = +el.getAttribute('lon')
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) continue
    const alt = Number(get('ele')),
      timestamp = Date.parse(get('time'))
    raw.push({
      lat,
      lon,
      alt: Number.isFinite(alt) ? alt : null,
      timestamp: Number.isFinite(timestamp) ? timestamp : null,
      cut: el.parentNode !== segment,
    })
    segment = el.parentNode
  }
  if (raw.length < 2) throw Error('В GPX нет маршрута с двумя точками')
  return { raw, timed: raw.every((p) => Number.isFinite(p.timestamp)) }
}
export function trackFile(points, format) {
  if (format === 'csv') {
    const rows = ['seconds,latitude,longitude,elevation_m,speed_m_s,distance_m,heading_deg,segment']
    for (const p of points)
      rows.push(
        [
          p.t.toFixed(3),
          p.lat,
          p.lon,
          p.alt,
          p.speed.toFixed(3),
          p.distance.toFixed(2),
          (((p.heading % 360) + 360) % 360).toFixed(2),
          p.segment,
        ].join(','),
      )
    return new Blob([rows.join('\n')], { type: 'text/csv' })
  }
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="GoProMap" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>',
  ]
  for (const [i, p] of points.entries()) {
    if (p.cut && i) lines.push('</trkseg><trkseg>')
    lines.push(
      '<trkpt lat="' +
        p.lat +
        '" lon="' +
        p.lon +
        '">' +
        (p.alt != null ? '<ele>' + p.alt.toFixed(2) + '</ele>' : '') +
        (p.timestamp ? '<time>' + new Date(p.timestamp).toISOString() + '</time>' : '') +
        '</trkpt>',
    )
  }
  lines.push('</trkseg></trk></gpx>')
  return new Blob([lines.join('\n')], { type: 'application/gpx+xml' })
}
export function formatSize(bytes) {
  return bytes >= 1e9 ? (bytes / 1e9).toFixed(2) + ' ГБ' : (bytes / 1e6).toFixed(1) + ' МБ'
}
