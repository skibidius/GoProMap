import React, { useEffect, useRef, useState } from 'react'
import {
  Trash2,
  Upload,
  Download,
  Undo2,
  Minus,
  Plus,
  Check,
  LockKeyhole,
  LocateFixed,
  Globe2,
} from 'lucide-react'
import { build } from './updates.mjs'
import { Modal, IconButton } from './common'
import { save, basename } from '../lib/files.mjs'
import { readStyle, themes } from '../lib/style.mjs'
import { clamp, DEG, geographic, mercator, metres, trackBounds, WORLD } from '../lib/track.mjs'
import { tilePlan, paintTile, fetchMap } from '../lib/maps.mjs'

const key = 'gopromap-presets-v1'
export function Presets({ s, close, apply }) {
  const [list, set] = useState(() => {
    try {
      const a = JSON.parse(localStorage.getItem(key))
      return Array.isArray(a) ? a : []
    } catch {
      return []
    }
  })
  const [name, setName] = useState(''),
    [error, setError] = useState('')
  const importer = useRef()
  const write = (next) => {
    try {
      localStorage.setItem(key, JSON.stringify(next))
      set(next)
      setError('')
      setName('')
    } catch {
      setError('Браузер запретил запись. Сохраните стиль в файл.')
    }
  }
  const add = () => {
    if (!name.trim()) return
    if (list.some((x) => x.name === name.trim())) {
      setError('Стиль с таким именем уже есть')
      return
    }
    write([{ name: name.trim(), style: { ...s, keys: undefined, offset: 0 } }, ...list])
  }
  const download = (style) => {
    save(
      new Blob(
        [
          JSON.stringify(
            { app: 'GoProMap', version: 1, style: { ...style, keys: undefined, offset: 0 } },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
      basename(name || 'GoProMap') + '.json',
    )
  }
  const load = async (file) => {
    if (!file) return
    try {
      if (file.size > 50000) throw Error()
      const obj = JSON.parse(await file.text())
      if (obj.app !== 'GoProMap' || obj.version !== 1 || !obj.style) throw Error()
      apply(readStyle(obj.style))
    } catch {
      setError('Выберите JSON со стилем GoProMap')
    }
  }
  return (
    <Modal title="Мои стили" close={close}>
      <p>
        Сохраните текущее оформление в браузере или перенесите его на другое устройство. Видео и точки
        маршрута в стиль не входят.
      </p>
      <div className="savePreset">
        <input
          className="textInput"
          placeholder="Название стиля"
          maxLength={36}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button className="primary" disabled={!name.trim()} onClick={add}>
          Сохранить
        </button>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="presets">
        {list.map((p, i) => (
          <div key={p.name}>
            <button className="saved" onClick={() => apply(readStyle(p.style))}>
              <i style={{ background: p.style?.accent }} />
              {p.name}
            </button>
            <IconButton icon={Download} label="Выгрузить JSON" onClick={() => download(p.style)} size={16} />
            <IconButton
              icon={Trash2}
              label="Удалить стиль"
              onClick={() => write(list.filter((_, j) => i !== j))}
              size={16}
            />
          </div>
        ))}
      </div>
      <div className="splitBtns">
        <button className="secondary" onClick={() => download(s)}>
          <Download size={15} />
          Текущий в JSON
        </button>
        <button className="secondary" onClick={() => importer.current.click()}>
          <Upload size={15} />
          Из файла
        </button>
      </div>
      <input hidden ref={importer} type="file" accept=".json" onChange={(e) => load(e.target.files[0])} />
    </Modal>
  )
}

export function Help({ close, updates, next }) {
  return (
    <Modal title="Как пользоваться GoProMap" width={540} close={close} className="help">
      <div className="releases">
        <div>
          <b>GoProMap</b> <code>{build.slice(0, 8)}</code>
          <small role="status">
            {
              {
                idle: '',
                checking: 'Проверяю…',
                current: 'Установлена последняя версия',
                ready: 'Доступна новая версия',
                local: 'Версия для разработки',
                offline: 'Сервер пока недоступен',
              }[updates.status]
            }
          </small>
        </div>
        <button
          className="link"
          disabled={updates.status === 'checking'}
          onClick={updates.available ? next : updates.check}
        >
          {updates.available ? 'Обновить' : 'Проверить обновления'}
        </button>
      </div>
      <ol>
        <li>
          <b>Откройте видео</b> или перетащите его в окно. Для 5,3K HEVC лучше всего подходит Chrome или Edge
          с аппаратным ускорением.
        </li>
        <li>
          Вкладка <b>Трек</b> позволяет импортировать GPX и настроить сдвиг времени. Если GPS прерывается,
          пробелы видны на графике скорости. Сомнительные участки исключаются фильтром.
        </li>
        <li>
          Перетащите карту по кадру. На вкладке <b>Карта</b> выберите подложку и включите движение по курсу
          или гироскопу. Данные гироскопа сами по себе не определяют местоположение.
        </li>
        <li>
          Потяните границы клипа на таймлайне. В <b>Экспорте</b> выберите готовый ролик, прозрачный слой или
          отдельный кадр.
        </li>
      </ol>
      <div className="shortcuts">
        {[
          ['Пробел', 'Воспроизведение'],
          ['← →', 'На 5 секунд'],
          ['Shift + ← →', 'На один кадр'],
          ['I / O', 'Начало и конец'],
          ['F', 'Полный экран'],
          ['H', 'Оригинал'],
          ['K', 'Ключевой кадр'],
          ['⌘ / Ctrl + Z', 'Отменить'],
          ['⌘ / Ctrl + O', 'Открыть файл'],
        ].map(([key, label]) => (
          <div key={key}>
            <kbd>{key}</kbd>
            {label}
          </div>
        ))}
      </div>
      <div className="privacy">
        <LockKeyhole size={17} />
        <span>
          Видео обрабатывается локально. Загрузка улиц и рельефа для вашего трека передаёт OpenFreeMap и
          Mapterhorn номера участков карты после вашего разрешения.
        </span>
      </div>
      <p className="footnote">
        Демо использует условную телеметрию и фрагмент{' '}
        <a
          href="https://commons.wikimedia.org/wiki/File:Aerial_views_of_the_Swiss_Alps.webm"
          target="_blank"
          rel="noreferrer"
        >
          Aerial views of the Swiss Alps
        </a>{' '}
        от anotherview по{' '}
        <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
          CC BY 3.0
        </a>
        . Видео сокращено, изменены цвет и размер. При публикации демо сохраните указание автора и лицензии.{' '}
        <a href="./NOTICES.txt" target="_blank" rel="noreferrer">
          Библиотеки и шрифты
        </a>
        .
      </p>
    </Modal>
  )
}

export function MapConsent({ close, accept }) {
  return (
    <Modal title="Загрузить улицы OpenStreetMap?" close={close}>
      <p>
        Браузер запросит у OpenFreeMap фрагменты карты вокруг маршрута. По номерам этих фрагментов сервис
        сможет определить район съёмки. Видео и файлы GPS останутся на устройстве.
      </p>
      <p>Разрешение действует для текущего трека. Подпись можно перенести из кадра в описание или титры.</p>
      <div className="splitBtns">
        <button className="secondary" onClick={close}>
          Отмена
        </button>
        <button className="primary" onClick={accept}>
          <Globe2 size={16} />
          Загрузить
        </button>
      </div>
    </Modal>
  )
}

export function DrawRoute({ meta, tiles, apply, close }) {
  const canvas = useRef(),
    cache = useRef(new WeakMap())
  const initial = trackBounds(meta.points)
  const [center, setCenter] = useState(meta.points.length && !meta.relative ? [initial.cx, initial.cy] : null)
  const [value, setValue] = useState('')
  const [span, setSpan] = useState(
    meta.points.length
      ? clamp(
          Math.max(initial.w, initial.h * 2) * WORLD * Math.cos(meta.points[0].lat * DEG) * 1.5,
          160,
          60000,
        )
      : 650,
  )
  const [raw, setRaw] = useState([]),
    [data, setData] = useState(tiles)
  const [pending, setPending] = useState(false),
    [error, setError] = useState('')
  const W = 1120,
    H = 564
  const [x0, y0] = center || [0.5, 0.5]
  const factor = Math.cos(geographic(x0, y0).lat * DEG) * WORLD
  const k = (W * factor) / span
  const point = ({ x, y }) => [(x - x0) * k + W / 2, (y - y0) * k + H / 2]
  const distance = raw.reduce((a, p, i) => (i ? a + metres(raw[i - 1], p) : 0), 0)
  useEffect(() => {
    const c = canvas.current.getContext('2d')
    c.fillStyle = '#19242c'
    c.fillRect(0, 0, W, H)
    c.fillStyle = '#ffffff25'
    for (let i = 0; i < W; i += 32) for (let j = 0; j < H; j += 32) c.fillRect(i, j, 2, 2)
    if (data && center) {
      const style = {
        ...themes[2],
        labels: true,
        waterways: true,
        roads: true,
        buildings: true,
        terrain: true,
        streetWidth: 135,
      }
      for (const row of data.rows) {
        if (!cache.current.has(row)) cache.current.set(row, paintTile(row.data, style))
        const image = cache.current.get(row)
        const n = 2 ** row.z,
          size = k / n
        const [tx, ty] = point({ x: row.x / n, y: row.y / n })
        c.drawImage(image.tile, tx, ty, size + 0.5, size + 0.5)
        c.fillStyle = '#fffd'
        c.font = '18px Arial'
        for (const [x, y, text] of image.labels) c.fillText(text, tx + size * x, ty + size * y)
      }
    }
    const plot = (list, color, width) => {
      c.lineJoin = c.lineCap = 'round'
      c.lineWidth = width
      c.strokeStyle = color
      c.beginPath()
      for (const [i, p] of list.entries()) {
        const [x, y] = point(p)
        if (!i || p.cut) c.moveTo(x, y)
        else c.lineTo(x, y)
      }
      c.stroke()
    }
    if (meta.points.length && center) plot(meta.points, '#ffffff70', 3)
    plot(raw, '#bdf866', 6)
    raw.forEach((p, i) => {
      const [x, y] = point(p)
      c.fillStyle = i === 0 ? '#99eff5' : '#c3fc66'
      c.strokeStyle = '#091010'
      c.lineWidth = 3
      c.beginPath()
      c.arc(x, y, 9, 0, Math.PI * 2)
      c.fill()
      c.stroke()
    })
  }, [data, center, raw, span])
  const locate = () => {
    const [lat, lon] = value
      .trim()
      .split(/[,;\s]+/)
      .map(Number)
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180)
      return setError('Введите широту и долготу в градусах через запятую')
    setCenter(mercator(lat, lon))
    setRaw([])
    setData(null)
    setError('')
  }
  const load = async () => {
    setPending(true)
    setError('')
    try {
      const p = { x: x0, y: y0, ...geographic(x0, y0) }
      setData(await fetchMap(tilePlan([p], { span, follow: true, tilt: 0 })))
    } catch {
      setError('Не удалось загрузить улицы. Попробуйте ещё раз.')
    }
    setPending(false)
  }
  const down = (e) => {
    if (e.button !== 0) return
    const box = canvas.current.getBoundingClientRect()
    const pos = (e) => [((e.clientX - box.left) * W) / box.width, ((e.clientY - box.top) * H) / box.height]
    const [a, b] = pos(e)
    const idx = raw.findIndex((p) => {
      const [x, y] = point(p)
      return Math.hypot(x - a, y - b) < 18
    })
    let moved = false
    const change = (event) => {
      const [u, v] = pos(event)
      const x = x0 + (u - W / 2) / k,
        y = y0 + (v - H / 2) / k
      if (idx >= 0) setRaw(raw.map((p, i) => (i === idx ? { x, y, ...geographic(x, y) } : p)))
      else if (moved && center) setCenter([x0 - (u - a) / k, y0 - (v - b) / k])
      else if (!moved) setRaw([...raw, { x, y, ...geographic(x, y) }])
    }
    const move = (ev) => {
      if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 4) moved = true
      if (moved && (center || idx >= 0)) change(ev)
    }
    const end = (ev) => {
      if (!moved) change(ev)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
  }
  return (
    <Modal title="Нарисовать маршрут" width={760} close={close}>
      <p>
        Щелчок ставит точку. Перетаскивайте точки для правки. Движение будет равномерным по всей длине видео.
      </p>
      {!center && (
        <p className="hint">
          Пока это условная схема. Чтобы привязать путь к местности, сначала укажите координаты центра.
        </p>
      )}
      <div className="locate">
        <input
          className="textInput"
          placeholder="Широта, долгота"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && locate()}
        />
        <button
          className="secondary"
          disabled={!value || pending}
          title="Сменить центр и сбросить точки"
          onClick={locate}
        >
          <LocateFixed size={15} />К точке
        </button>
        <button className="secondary" disabled={!center || pending} onClick={load}>
          <Globe2 size={15} />
          {pending ? 'Загрузка…' : 'Улицы OSM'}
        </button>
      </div>
      <div className="manual">
        <canvas width={W} height={H} ref={canvas} onPointerDown={down} />
        {data && <small>{data.attribution}</small>}
      </div>
      <div className="manualTools">
        <IconButton icon={Minus} label="Уменьшить" onClick={() => setSpan(Math.min(60000, span * 1.5))} />
        <span>{Math.round(span)} м</span>
        <IconButton icon={Plus} label="Увеличить" onClick={() => setSpan(Math.max(15, span / 1.5))} />
        <span className="spacer" />
        <span>
          {raw.length} точек · {Math.round(distance)} м
        </span>
        <IconButton
          icon={Undo2}
          label="Убрать последнюю точку"
          onClick={() => setRaw(raw.slice(0, -1))}
          disabled={!raw.length}
        />
        <IconButton icon={Trash2} label="Очистить" onClick={() => setRaw([])} disabled={!raw.length} />
      </div>
      <p className="hint">
        «Улицы OSM» запрашивают фрагменты видимого района у OpenFreeMap. При смене центра вручную точки
        сбрасываются.
      </p>
      {error && <div className="error">{error}</div>}
      <button
        className="primary full"
        disabled={distance < 0.1}
        onClick={() =>
          apply({
            name: center ? 'Ручной маршрут' : 'Условный маршрут',
            raw,
            timed: false,
            relative: !center,
          })
        }
      >
        <Check size={16} />
        Применить маршрут
      </button>
    </Modal>
  )
}
