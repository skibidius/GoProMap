import React, { useEffect, useState, useRef } from 'react'
import { Sun, Moon, SunMoon, Check, Satellite, Orbit, MapPinOff, LoaderCircle } from 'lucide-react'
import { IconButton } from './common'
import { formatTime } from '../lib/style.mjs'

const modes = [
  ['auto', 'Как в системе', SunMoon],
  ['light', 'Светлая', Sun],
  ['dark', 'Тёмная', Moon],
]
const storageKey = 'gopromap-appearance'
export function Appearance() {
  const [mode, setMode] = useState(document.documentElement.dataset.appearance || 'auto')
  const [show, setShow] = useState(false)
  const button = useRef()
  useEffect(() => {
    const scheme = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => {
      const active = mode === 'auto' ? (scheme.matches ? 'dark' : 'light') : mode
      document.documentElement.dataset.theme = active
      document.documentElement.style.colorScheme = active
      document.documentElement.dataset.appearance = mode
      document.querySelector('meta[name=theme-color]').content = active === 'dark' ? '#18181a' : '#f6f6f8'
    }
    const update = (e) => {
      if (e.key === storageKey) setMode(modes.find((x) => x[0] === e.newValue)?.[0] || 'auto')
    }
    sync()
    scheme.addEventListener('change', sync)
    window.addEventListener('storage', update)
    return () => {
      scheme.removeEventListener('change', sync)
      window.removeEventListener('storage', update)
    }
  }, [mode])
  useEffect(() => {
    if (!show) return
    const hide = (e) => {
      if (e.key === 'Escape') {
        setShow(false)
        button.current?.querySelector('button').focus()
      }
    }
    document.addEventListener('keydown', hide)
    return () => document.removeEventListener('keydown', hide)
  }, [show])
  const choose = (next) => {
    setMode(next)
    setShow(false)
    try {
      localStorage.setItem(storageKey, next)
    } catch {}
  }
  return (
    <div
      ref={button}
      className="appearance"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setShow(false)
      }}
    >
      <IconButton
        label="Тема интерфейса"
        size={19}
        aria-expanded={show}
        icon={modes.find((x) => x[0] === mode)[2]}
        active={show}
        onClick={() => setShow(!show)}
      />
      {show && (
        <>
          <div className="backdrop" onClick={() => setShow(false)} />
          <div className="pop modeMenu" aria-label="Тема">
            {modes.map(([key, title, Icon]) => (
              <button key={key} aria-pressed={key === mode} onClick={() => choose(key)}>
                <Icon size={16} />
                {title}
                <span className="spacer" />
                {mode === key && <Check size={16} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
export function FileSummary({ meta, offset, loading, seek, setTab, showInfo, onFile }) {
  const gps = !!meta.points.length,
    first = Math.max(0, (meta.points[0]?.t || 0) - offset)
  return (
    <div className="fileBar">
      <div className="fileLine">
        <button className="filename" onClick={onFile} title="Сменить видео">
          <span>{meta.name}</span>
        </button>
        {meta.demo && (
          <button className="demoBadge" onClick={showInfo} title="О демонстрационном ролике">
            Демо
          </button>
        )}
      </div>
      <div className="contextLine">
        <span className="resolution">
          {meta.width} × {meta.height}
          {meta.fps ? ' · ' + (+meta.fps.toFixed(2)).toLocaleString('ru-RU') + ' fps' : ''}
        </span>
        {loading ? (
          <span className="fileStatus">
            <LoaderCircle size={12} className="spin" />
            Читаю данные
          </span>
        ) : (
          <>
            <button
              className={'fileStatus' + (!gps ? ' warn' : '')}
              onClick={gps && first > 3 ? () => seek(first + 0.1) : () => setTab('path')}
              title={gps ? 'Маршрут и синхронизация' : 'Добавить трек'}
            >
              {gps ? <Satellite size={12.5} /> : <MapPinOff size={12.5} />}
              {gps ? (first > 3 ? 'GPS с ' + formatTime(first) : 'GPS') : 'Нет GPS'}
            </button>
            {meta.hasGyro && (
              <button
                className="fileStatus gyro"
                onClick={() => setTab('3d')}
                title="Настроить движение карты"
              >
                <Orbit size={12.5} />
                Гироскоп
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
