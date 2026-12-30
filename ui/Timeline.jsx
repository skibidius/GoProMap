import React, { useEffect, useRef, useState, useMemo } from 'react'
import {
  Diamond,
  DiamondPlus,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Camera,
  Scissors,
  Undo2,
  Repeat2,
  ZoomIn,
  ZoomOut,
  ChevronDown,
  Activity,
  Eye,
  EyeOff,
} from 'lucide-react'
import { IconButton } from './common'
import { formatTime } from '../lib/style.mjs'
import { clamp } from '../lib/track.mjs'
import { keyAt } from '../lib/keyframes.mjs'
import { filmWorker } from '../lib/workers.mjs'

// Store just 18 keyframes. Reframe the existing strip when zoom or screen
// size changes, without seeking or spinning up another video decoder.
function Filmstrip({ file, video, info }) {
  const film = useRef()
  useEffect(() => {
    const canvas = film.current,
      c = canvas.getContext('2d', { alpha: false })
    const count = 18,
      width = 146,
      height = 82
    const sheet = document.createElement('canvas')
    sheet.width = count * width
    sheet.height = height
    const source = sheet.getContext('2d', { alpha: false })
    let raf = 0
    const paint = () => {
      raf = 0
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!w || !h) return
      const ratio = Math.min(devicePixelRatio || 1, 2)
      const W = Math.min(8192, Math.round(w * ratio)),
        H = Math.min(128, Math.round(h * ratio))
      if (canvas.width !== W) canvas.width = W
      if (canvas.height !== H) canvas.height = H
      const cells = Math.max(1, Math.round(w / h / 1.76))
      const aspect = w / (cells * h)
      const sw = Math.min(width, height * aspect),
        sh = Math.min(height, width / aspect)
      for (let i = 0; i < cells; i++) {
        const frame = Math.floor(((i + 0.5) * count) / cells)
        const x = Math.round((i * W) / cells)
        c.drawImage(
          sheet,
          frame * width + (width - sw) / 2,
          (height - sh) / 2,
          sw,
          sh,
          x,
          0,
          Math.round(((i + 1) * W) / cells) - x,
          H,
        )
      }
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(canvas)
    const v = video.current
    let preview,
      worker,
      received = false
    const firstFrame = () => {
      if (received || v?.readyState < 2 || !v.videoWidth) return
      const k = Math.max(width / v.videoWidth, height / v.videoHeight)
      const sw = width / k,
        sh = height / k
      source.drawImage(v, (v.videoWidth - sw) / 2, (v.videoHeight - sh) / 2, sw, sh, 0, 0, width, height)
      for (let i = 1; i < count; i++)
        source.drawImage(sheet, 0, 0, width, height, i * width, 0, width, height)
      schedule()
    }
    if (!file) {
      preview = new Image()
      preview.onload = () => {
        source.drawImage(preview, 0, 0)
        schedule()
      }
      preview.src = import.meta.env.BASE_URL + 'strip.jpg'
    } else {
      firstFrame()
      v?.addEventListener('loadeddata', firstFrame, { once: true })
      worker = filmWorker()
      worker.onmessage = ({ data }) => {
        if (data.info) return info(data.info)
        received = true
        source.drawImage(data.bitmap, data.index * width, 0, width, height)
        data.bitmap.close()
        schedule()
      }
      worker.postMessage({ file, count })
    }
    return () => {
      if (preview) preview.onload = null
      worker?.terminate()
      v?.removeEventListener('loadeddata', firstFrame)
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [file])
  return <canvas className="filmstrip" ref={film} aria-label="Кадры видео" />
}

const Chart = React.memo(function Chart({ meta, field, offset }) {
  const d = useMemo(() => {
    const gyro = field === 'g' || field === 'roll'
    const list = gyro ? meta.motion : meta.points
    let min = Infinity,
      max = -Infinity
    for (const p of list) {
      if (p[field] != null) {
        min = Math.min(p[field], min)
        max = Math.max(p[field], max)
      }
    }
    const step = Math.max(1, Math.floor(list.length / 1350))
    let line = '',
      fill = '',
      prev,
      first
    const close = () => {
      if (prev) fill += ' L' + prev.x + ' 47 H' + first + ' Z '
      prev = null
    }
    for (let i = 0; i < list.length; i += step) {
      const p = list[i],
        value = p[field]
      if (value == null) {
        close()
        continue
      }
      const x = (((p.t - (gyro ? 0 : offset)) / meta.duration) * 1200).toFixed(2)
      const y = (38 - (31 * (value - min)) / (max - min || 1)).toFixed(1)
      if (!prev || prev.segment !== p.segment) {
        close()
        first = x
      }
      const path = (prev ? 'L' : 'M') + x + ' ' + y + ' '
      line += path
      fill += path
      prev = { x, segment: p.segment }
    }
    close()
    return { line, fill }
  }, [meta, field, offset])
  return (
    <svg className="chart" viewBox="0 0 1200 47" preserveAspectRatio="none">
      <defs>
        <linearGradient id="chartFill" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0" stopColor="var(--chart)" stopOpacity=".28" />
          <stop offset="1" stopColor="var(--chart)" stopOpacity=".02" />
        </linearGradient>
      </defs>
      <path d={d.fill} fill="url(#chartFill)" />
      <path
        d={d.line}
        stroke="var(--chart)"
        fill="none"
        strokeWidth="1.45"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
})

export function Timeline({
  video,
  meta,
  file,
  trim,
  setTrim,
  seek,
  togglePlay,
  playing,
  fullscreen,
  onFull,
  snapshot,
  updateInfo,
  offset,
  onTrack,
  disabled,
  keys,
  keyframe,
  hidden,
  setHidden,
}) {
  const [time, setTime] = useState(0),
    [muted, setMuted] = useState(false),
    [rate, setRate] = useState(1)
  const [zoom, setZoom] = useState(1),
    [field, setField] = useState('speed')
  const [loop, setLoop] = useState(false)
  const timeline = useRef(),
    scroller = useRef()
  const duration = meta.duration
  const chartField =
    (field === 'speed' || field === 'alt') && !meta.points.length ? (meta.hasGyro ? 'roll' : 'g') : field
  useEffect(() => {
    setZoom(1)
    setLoop(false)
    setField('speed')
    setTime(0)
  }, [file])
  useEffect(() => {
    const v = video.current
    if (!v) return
    let raf = 0,
      last = 0
    const update = () => {
      let t = v.currentTime
      if (!v.paused && t >= trim[1] - 0.008) {
        if (loop) {
          v.currentTime = trim[0]
          t = trim[0]
        } else {
          v.pause()
          t = trim[1]
        }
      }
      setTime(t)
      if (!v.paused && scroller.current && zoom > 1) {
        const el = scroller.current,
          pos = (t / duration) * el.scrollWidth
        if (pos < el.scrollLeft || pos > el.scrollLeft + el.clientWidth) el.scrollLeft = pos - 20
      }
    }
    const tick = (ts) => {
      if (ts - last > 42) {
        update()
        last = ts
      }
      if (!v.paused) raf = requestAnimationFrame(tick)
    }
    const play = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(tick)
    }
    v.playbackRate = rate
    v.muted = muted
    v.loop = loop && trim[0] === 0 && trim[1] >= duration - 0.04
    if (!v.paused) play()
    v.addEventListener('play', play)
    for (const event of ['timeupdate', 'seeked', 'seeking', 'loadedmetadata', 'pause'])
      v.addEventListener(event, update)
    update()
    return () => {
      v.removeEventListener('play', play)
      for (const event of ['timeupdate', 'seeked', 'seeking', 'loadedmetadata', 'pause'])
        v.removeEventListener(event, update)
      cancelAnimationFrame(raf)
    }
  }, [file, duration, trim, loop, rate, muted, zoom])
  const scrub = (e, edge) => {
    if (!duration || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const { left, width } = timeline.current.getBoundingClientRect()
    const v = video.current,
      wasPlaying = !v.paused
    v.pause()
    const x = (t) => clamp(((t - left) / width) * duration, 0, duration)
    const start = x(e.clientX)
    let target = time,
      id
    const move = (ev) => {
      const t = x(ev.clientX)
      if (edge === 0) {
        target = clamp(trim[0] + t - start, 0, trim[1] - 0.1)
        setTrim([target, trim[1]])
      } else if (edge === 1) {
        target = clamp(trim[1] + t - start, trim[0] + 0.1, duration)
        setTrim([trim[0], target])
      } else target = t
      cancelAnimationFrame(id)
      id = requestAnimationFrame(() => seek(target))
    }
    const end = () => {
      cancelAnimationFrame(id)
      seek(target)
      if (wasPlaying && edge == null) v.play().catch(() => {})
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
    move(e)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  const ticks = useMemo(() => {
    const step =
      [0.1, 0.2, 0.5, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600, 900, 1800, 3600].find(
        (x) => x >= duration / (zoom * 10),
      ) || 7200
    return Array.from({ length: Math.min(800, Math.floor(duration / step) + 1) }, (_, i) => i * step)
  }, [duration, zoom])
  const a = (trim[0] / duration) * 100,
    b = (trim[1] / duration) * 100
  const position = clamp((time / duration) * 100, 0, 100)
  const hasAltitude = useMemo(() => meta.points.some((p) => p.alt != null), [meta.points])
  const noData = !meta.points.length && !meta.motion.length
  return (
    <div className="timeline">
      <div className="transport">
        <div className="transportSide left">
          {meta.hasAudio && (
            <IconButton
              label={muted ? 'Включить звук' : 'Выключить звук'}
              icon={muted ? VolumeX : Volume2}
              onClick={() => setMuted(!muted)}
            />
          )}
          <div className="timecode">
            <b>{formatTime(time, 1)}</b>
            <span>/</span>
            {formatTime(duration)}
          </div>
        </div>
        <div className="transportCenter">
          <IconButton
            icon={SkipBack}
            label="Назад на 5 секунд (←)"
            onClick={() => seek(time - 5)}
            size={18}
          />
          <button
            className="play"
            disabled={disabled}
            aria-label={playing ? 'Пауза' : 'Воспроизвести'}
            title="Пробел"
            onClick={togglePlay}
          >
            {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
          <IconButton
            icon={SkipForward}
            label="Вперёд на 5 секунд (→)"
            onClick={() => seek(time + 5)}
            size={18}
          />
        </div>
        <div className="transportSide">
          <label className="rate" title="Скорость воспроизведения">
            {rate}×<ChevronDown size={13} />
            <select
              aria-label="Скорость воспроизведения"
              value={rate}
              onChange={(e) => setRate(+e.target.value)}
            >
              {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
          <IconButton
            label={hidden ? 'Показать наложение' : 'Скрыть наложение (H)'}
            active={hidden}
            icon={hidden ? EyeOff : Eye}
            size={18}
            onClick={() => setHidden(!hidden)}
          />
          <IconButton icon={Camera} label="Снимок кадра PNG" onClick={snapshot} disabled={disabled} />
          <IconButton icon={fullscreen ? Minimize2 : Maximize2} label="На весь экран (F)" onClick={onFull} />
        </div>
      </div>
      <div className="tracks">
        <div className="trackTools">
          <button
            className={'toolBtn' + (a > 0 || b < 99.99 ? ' mark' : '')}
            title="Задать границы фрагмента клавишами I и O"
            onClick={() => {
              if (time >= trim[1] - 0.1) return
              setTrim([time, trim[1]])
            }}
          >
            <Scissors size={15} />
            <span>Начало</span>
            <kbd>I</kbd>
          </button>
          <button
            className="toolBtn"
            onClick={() => time > trim[0] + 0.1 && setTrim([trim[0], Math.min(duration, time)])}
          >
            <span>Конец</span>
            <kbd>O</kbd>
          </button>
          {(a > 0 || b < 99.99) && (
            <IconButton
              icon={Undo2}
              label="Сбросить обрезку"
              onClick={() => setTrim([0, duration])}
              size={16}
            />
          )}
          <IconButton
            icon={Repeat2}
            className="loopBtn"
            size={16}
            label="Повторять фрагмент"
            active={loop}
            onClick={() => setLoop(!loop)}
          />
          <IconButton
            label={keyAt(keys, time) >= 0 ? 'Удалить ключевой кадр (K)' : 'Добавить ключевой кадр (K)'}
            className="keyBtn"
            size={17}
            active={!!keys?.length}
            icon={keyAt(keys, time) >= 0 ? Diamond : DiamondPlus}
            onClick={keyframe}
          />
          <div className="spacer" />
          {!noData && (
            <label className="fieldSelect">
              <Activity size={15} />
              {{ speed: 'Скорость', alt: 'Высота', roll: 'Крен', g: 'Перегрузка' }[chartField]}
              <ChevronDown size={13} />
              <select
                aria-label="График на таймлайне"
                value={chartField}
                onChange={(e) => setField(e.target.value)}
              >
                <option value="speed" disabled={!meta.points.length}>
                  Скорость
                </option>
                <option value="alt" disabled={!hasAltitude}>
                  Высота
                </option>
                <option value="roll" disabled={!meta.hasGyro}>
                  Крен
                </option>
                <option value="g" disabled={!meta.hasAccel}>
                  Перегрузка
                </option>
              </select>
            </label>
          )}
          <div className="zoom">
            <IconButton
              icon={ZoomOut}
              label="Сжать шкалу"
              size={16}
              disabled={zoom === 1}
              onClick={() => setZoom(Math.max(1, zoom - 1))}
            />
            <input
              type="range"
              min={1}
              max={10}
              value={zoom}
              style={{ '--progress': ((zoom - 1) / 9) * 100 + '%' }}
              onChange={(e) => setZoom(+e.target.value)}
              aria-label="Масштаб таймлайна"
            />
            <IconButton
              icon={ZoomIn}
              label="Растянуть шкалу"
              size={16}
              disabled={zoom === 10}
              onClick={() => setZoom(Math.min(10, zoom + 1))}
            />
          </div>
        </div>
        <div className="trackScroll" ref={scroller}>
          <div ref={timeline} className="trackBody" style={{ width: zoom * 100 + '%' }} onPointerDown={scrub}>
            <div className="ruler">
              {ticks.map((t, i) => (
                <div
                  key={i}
                  style={{
                    left: (t / duration) * 100 + '%',
                    width: ((ticks[1] || duration) / duration) * 100 + '%',
                  }}
                >
                  <span>{formatTime(t, duration / zoom < 10 ? 1 : 0)}</span>
                </div>
              ))}
            </div>
            <div className="clips">
              <Filmstrip file={file} video={video} info={updateInfo} />
              <div className="chartRow">
                {noData ? (
                  <button onPointerDown={(e) => e.stopPropagation()} onClick={onTrack}>
                    + Загрузить трек GPX
                  </button>
                ) : (
                  <Chart meta={meta} field={chartField} offset={offset} />
                )}
              </div>
              <div className="dim start" style={{ width: a + '%' }} />
              <div className="dim end" style={{ width: 100 - b + '%' }} />
              <div className="selection" style={{ left: a + '%', width: b - a + '%' }}>
                {[0, 1].map((id) => (
                  <button
                    key={id}
                    className={'edge ' + (id ? 'out' : 'in')}
                    onPointerDown={(e) => scrub(e, id)}
                    title={id ? 'Конец фрагмента' : 'Начало фрагмента'}
                    aria-label={id ? 'Конец фрагмента' : 'Начало фрагмента'}
                  >
                    <i />
                  </button>
                ))}
              </div>
            </div>
            {keys?.map((key) => (
              <button
                key={key.t}
                className="timelineKey"
                title={'Ключ · ' + formatTime(key.t, 2)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => {
                  video.current.pause()
                  seek(key.t)
                }}
                style={{ left: (key.t / duration) * 100 + '%' }}
              >
                <Diamond size={12} fill="currentColor" />
              </button>
            ))}
            <div className="playhead" style={{ left: position + '%' }}>
              <i />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
