import React from 'react'
import { Check } from 'lucide-react'

const lines = [
  'M-7 12 L31 3 65 19 96 14 130 33',
  'M-9 57 L7 49 15 23 48 10 69 -8',
  'M7 88 L34 49 76 41 93 29 120 20',
  'M-8 32 L12 30 39 40 60 41 72 51 98 46 133 42',
  'M27 89 L35 69 57 53 73 67 90 83',
  'M58 90 L64 68 68 42 79 25 86 -8',
  'M6 -5 L21 23 22 32 33 43 40 62 49 83',
  'M44 -6 L42 21 65 37 86 41 103 64',
  'M81 91 L90 64 126 71',
  'M-5 41 L18 37 24 24 49 18 63 9 67 -8',
  'M-6 69 L24 53 46 49 50 36 58 26 70 27 82 34 104 31 130 19',
]
export function ThemeTile({ theme: t, selected, onClick }) {
  const id = 'tile-' + t.id,
    dark = t.id !== 'ice' && t.id !== 'material'
  return (
    <button className={'themeTile ' + (selected ? 'chosen' : '')} aria-pressed={selected} onClick={onClick}>
      <div className="themeImage">
        <svg viewBox="0 0 120 74" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
          <defs>
            <linearGradient id={id} x1="0%" y1="0%" x2="95%" y2="100%">
              <stop offset="0" stopColor={t.id === 'glass' ? '#9ca8a3' : t.land} />
              <stop offset=".62" stopColor={t.bg} />
              <stop offset="1" stopColor={t.id === 'glass' ? '#576d6e' : t.bg} />
            </linearGradient>
            <pattern
              id={id + 'p'}
              width="12"
              height="14"
              patternTransform="rotate(-24)"
              patternUnits="userSpaceOnUse"
            >
              <path d="M0 0H12V14H0Z" fill="none" stroke={t.street} strokeWidth=".42" />
              <rect x="2" y="2" width="4" height="9" fill={t.street} opacity=".35" />
            </pattern>
          </defs>
          <rect width="120" height="74" fill={'url(#' + id + ')'} />
          <path
            d="M0 0H32L27 12 16 22 0 20ZM48 74L55 52 72 51 82 65 79 74M74 0H120V25L107 18 94 22 80 13Z"
            fill={t.land}
            opacity=".62"
          />
          <rect width="120" height="74" fill={'url(#' + id + 'p)'} opacity=".46" />
          <g fill="none" stroke={t.street} strokeOpacity={dark ? '.48' : '.98'} strokeLinejoin="round">
            {lines.map((d, i) => (
              <path key={i} d={d} strokeWidth={i % 3 === 0 ? 1.8 : 0.94} />
            ))}
          </g>
          <path
            d="M-8 66 Q8 73 33 65T78 60Q95 62 98 39T125 8 L127 19 Q108 20 106 39T79 67Q63 61 39 72T-8 73Z"
            fill={t.water}
            opacity=".91"
          />
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M-4 64L19 51 31 54 42 48 47 29 57 27 66 34 76 32 84 19 100 13 113 -3"
              stroke={dark ? '#121b264d' : '#fff'}
              strokeWidth="6"
            />
            <path
              d="M-4 64L19 51 31 54 42 48 47 29 57 27 66 34 76 32 84 19 100 13 113 -3"
              stroke={t.accent}
              strokeWidth="3.7"
            />
          </g>
          <circle cx="65" cy="33" r="11" fill={t.accent} opacity=".25" />
          <path
            d="M0 -9L6 6 0 3 -6 6Z"
            fill={t.accent}
            stroke="white"
            strokeWidth="2"
            strokeLinejoin="round"
            transform="translate(65 33) rotate(58)"
          />
        </svg>
        {selected && (
          <span>
            <Check size={11} strokeWidth={3.5} />
          </span>
        )}
      </div>
      <span>{t.name}</span>
    </button>
  )
}
