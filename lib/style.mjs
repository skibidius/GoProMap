const glass = {
  id: 'glass',
  name: 'Liquid Glass',
  bg: '#1d343c',
  ink: '#ffffff',
  accent: '#c2ff59',
  future: '#ffffff',
  water: '#528da5',
  land: '#799d8d',
  street: '#f1f9ff',
  opacity: 57,
  frost: 15,
  rim: 1.6,
  radius: 14,
  shadow: 45,
  sheen: 55,
  glow: 24,
  stroke: 5.5,
  shade: 65,
}
export const themes = [
  glass,
  {
    ...glass,
    id: 'material',
    name: 'Material',
    bg: '#e5ecdf',
    ink: '#142e27',
    accent: '#0877ed',
    future: '#9cb0c4',
    water: '#8fc8f6',
    land: '#8fce97',
    street: '#ffffff',
    opacity: 99,
    frost: 0,
    rim: 0,
    radius: 16,
    shadow: 39,
    sheen: 0,
    glow: 0,
    stroke: 6,
    shade: 95,
  },
  {
    ...glass,
    id: 'dark',
    name: 'Midnight',
    bg: '#12162c',
    ink: '#f7f8ff',
    accent: '#9d8aff',
    future: '#c3cef9',
    water: '#29385d',
    land: '#444b7a',
    street: '#909fcf',
    opacity: 95,
    frost: 0,
    rim: 1,
    radius: 10,
    shadow: 60,
    sheen: 5,
    glow: 36,
    shade: 88,
  },
  {
    ...glass,
    id: 'alpine',
    name: 'Alpine',
    bg: '#173932',
    ink: '#eefdeb',
    accent: '#ffb561',
    future: '#e7f3e5',
    water: '#468984',
    land: '#5a9666',
    street: '#deefc4',
    opacity: 94,
    frost: 3,
    rim: 1,
    radius: 11,
    shadow: 45,
    sheen: 7,
    glow: 0,
    shade: 90,
  },
  {
    ...glass,
    id: 'ice',
    name: 'Glacier',
    bg: '#ecf5ff',
    ink: '#10283b',
    accent: '#eb4862',
    future: '#93aec8',
    water: '#64addc',
    land: '#a3b8c5',
    street: '#ffffff',
    opacity: 85,
    frost: 13,
    rim: 2,
    radius: 12,
    shadow: 42,
    sheen: 46,
    glow: 0,
    shade: 94,
  },
  {
    ...glass,
    id: 'signal',
    name: 'Neon',
    bg: '#151926',
    ink: '#fffaff',
    accent: '#1eebff',
    future: '#eb6eff',
    water: '#245083',
    land: '#425067',
    street: '#8f92b0',
    opacity: 91,
    frost: 5,
    rim: 1.5,
    radius: 6,
    shadow: 55,
    sheen: 8,
    glow: 75,
    shade: 76,
  },
]

export const defaults = {
  ...glass,
  visibility: 100,
  ease: 'smooth',
  size: 28,
  shape: 'rect',
  x: 4,
  y: 93,
  base: 'contours',
  map: true,
  marker: 'arrow',
  markerSize: 105,
  markerColor: '#ffffff',
  pulse: true,
  outline: 2,
  outlineColor: '#132331',
  line: 'solid',
  trace: 'both',
  tail: 10,
  ends: true,
  lineOpacity: 100,
  compass: true,
  scale: false,
  zoom: 100,
  follow: false,
  span: 220,
  orientation: 'north',
  intensity: 55,
  stabilize: 35,
  view3d: true,
  motion3d: true,
  relief: true,
  tilt: 41,
  vertical: 82,
  pitchGain: 86,
  bank: 48,
  lift: 0,
  exaggeration: 75,
  hillshade: 78,
  sun: 243,
  contourSpacing: 25,
  terrainAlpha: 78,
  reliefColor: 'theme',
  imageAlpha: 100,
  bearing: 0,
  invert: false,
  nudge: 0,
  streetWidth: 100,
  labels: true,
  roads: true,
  buildings: true,
  terrain: true,
  waterways: true,
  grid: false,
  metrics: ['speed', 'alt'],
  units: 'metric',
  precision: 0,
  dataMode: 'attached',
  dataX: 96,
  dataY: 93,
  dataSize: 100,
  graph: false,
  graphField: 'alt',
  horizon: true,
  offset: 0,
  hideLost: false,
  showName: false,
  title: 'Мой маршрут',
  nameSize: 100,
}

export const metrics = {
  speed: 'Скорость',
  alt: 'Высота',
  distance: 'Расстояние',
  heading: 'Курс',
  roll: 'Крен',
  g: 'Перегрузка',
  time: 'Время видео',
  coords: 'Координаты',
}
export const options = {
  ease: ['smooth', 'linear', 'step'],
  shape: ['rect', 'circle', 'square', 'wide'],
  base: ['grid', 'contours', 'vector', 'image', 'none'],
  reliefColor: ['theme', 'forest', 'stone', 'ice', 'sunset', 'ocean'],
  marker: ['arrow', 'dot', 'pin', 'bike', 'off'],
  line: ['solid', 'dash', 'dots', 'speed'],
  trace: ['both', 'past', 'tail', 'full'],
  orientation: ['north', 'course', 'camera'],
  units: ['metric', 'imperial'],
  dataMode: ['attached', 'separate', 'off'],
  graphField: ['speed', 'alt', 'g', 'roll'],
}
const ranges = {
  visibility: [0, 100],
  x: [0, 100],
  y: [0, 100],
  dataX: [0, 100],
  dataY: [0, 100],
  size: [10, 75],
  dataSize: [50, 220],
  opacity: [0, 100],
  frost: [0, 30],
  rim: [0, 6],
  radius: [0, 45],
  shadow: [0, 100],
  sheen: [0, 100],
  glow: [0, 100],
  stroke: [1, 15],
  shade: [0, 100],
  markerSize: [40, 210],
  outline: [0, 8],
  tail: [1, 120],
  lineOpacity: [0, 100],
  zoom: [25, 600],
  span: [20, 20000],
  intensity: [0, 160],
  stabilize: [0, 100],
  tilt: [0, 70],
  vertical: [0, 250],
  pitchGain: [0, 200],
  bank: [0, 150],
  lift: [-40, 40],
  exaggeration: [0, 250],
  hillshade: [0, 100],
  sun: [0, 360],
  contourSpacing: [5, 250],
  terrainAlpha: [0, 100],
  imageAlpha: [0, 100],
  bearing: [-180, 180],
  nudge: [-40, 40],
  streetWidth: [10, 300],
  precision: [0, 1],
  offset: [-86400, 86400],
  nameSize: [50, 150],
}
export function readStyle(source) {
  const clean = { ...defaults }
  for (const [k, v] of Object.entries(defaults)) {
    const value = source?.[k]
    if (typeof value !== typeof v) continue
    if (options[k]) {
      if (options[k].includes(value)) clean[k] = value
    } else if (k === 'metrics') {
      if (Array.isArray(value))
        clean.metrics = [...new Set(value.filter((m) => Object.hasOwn(metrics, m)))].slice(0, 4)
    } else if (typeof v === 'boolean') clean[k] = value
    else if (typeof v === 'number' && Number.isFinite(value) && ranges[k]) {
      const [a, b] = ranges[k]
      clean[k] = Math.max(a, Math.min(b, k === 'precision' ? Math.round(value) : value))
    } else if (
      typeof v === 'string' &&
      (v.startsWith('#') ? /^#[0-9a-f]{6}$/i.test(value) : value.length <= 40)
    )
      clean[k] = value
  }
  return clean
}
export function cycleStyle(s, theme) {
  return {
    ...s,
    ...theme,
    markerColor: theme.ink,
    outlineColor: theme.ink === '#ffffff' ? '#112030' : theme.bg,
  }
}
export const formatTime = (time, digits = 0) => {
  const ms = Math.floor(Math.max(0, time || 0) * 1000)
  const h = Math.floor(ms / 3600000),
    m = Math.floor(ms / 60000) % 60,
    s = Math.floor(ms / 1000) % 60
  const pad = (x) => String(x).padStart(2, '0')
  return (
    (h ? pad(h) + ':' : '') +
    pad(m) +
    ':' +
    pad(s) +
    (digits
      ? '.' +
        String(ms % 1000)
          .padStart(3, '0')
          .slice(0, digits)
      : '')
  )
}
