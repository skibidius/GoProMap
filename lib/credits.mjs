// Source information is independent of the visual treatment. Original file
// metadata (including GPS tags) is never copied by the video conversion.
export function mapCredits(s, meta, tiles) {
  if (!s.map) return []
  const sources = []
  if (s.base === 'vector' && tiles)
    sources.push({
      short: '© OpenMapTiles · © OpenStreetMap',
      description:
        'OpenFreeMap (https://openfreemap.org/) · © OpenMapTiles (https://openmaptiles.org/) · Data from OpenStreetMap contributors (ODbL) https://www.openstreetmap.org/copyright',
    })
  if (s.relief && meta.dem)
    sources.push({
      short: meta.dem.key === 'demo' ? '© swisstopo' : 'mapterhorn.com/attribution',
      description:
        (meta.dem.key === 'demo' ? '© swisstopo · ' : '') +
        'Mapterhorn · https://mapterhorn.com/attribution/',
    })
  return sources
}
export function creditText(s, meta, tiles, onlyMap = false) {
  const messages = mapCredits(s, meta, tiles).map((r) => r.description)
  if (meta.demo && !onlyMap)
    messages.push(
      '«Aerial views of the Swiss Alps», anotherview (фрагмент, изменены размер и цвет) · https://commons.wikimedia.org/wiki/File:Aerial_views_of_the_Swiss_Alps.webm · CC BY 3.0 https://creativecommons.org/licenses/by/3.0/',
    )
  return messages.join('\n')
}
