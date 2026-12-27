import React from 'react'
import { Check } from 'lucide-react'

export function ThemeTile({ theme: t, selected, onClick }) {
  return (
    <button className={'themeTile ' + (selected ? 'chosen' : '')} aria-pressed={selected} onClick={onClick}>
      <div className="themeImage" style={{ background: t.bg }}>
        <img src={import.meta.env.BASE_URL + 'themes/' + t.id + '.webp'} alt="" />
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
