import React from 'react'
import { Check } from 'lucide-react'

export function ThemeTile({ theme: t, selected, onClick }) {
  return (
    <button className={'themeTile ' + (selected ? 'chosen' : '')} aria-pressed={selected} onClick={onClick}>
      <div className="themeImage" style={{ background: t.bg }}>
        <img src={new URL(`./themes/${t.id}.webp`, import.meta.url).href} alt="" />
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
