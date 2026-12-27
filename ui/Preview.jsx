import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Eye,
  EyeOff,
  FileVideo,
  Satellite,
  Orbit,
  MapPinOff,
  TriangleAlert,
  LoaderCircle,
} from 'lucide-react'
import { layout } from '../lib/overlay.mjs'
import { clamp, wrap } from '../lib/track.mjs'
import { formatTime } from '../lib/style.mjs'
import { IconButton } from './common'

export function Preview({
  video,
  meta,
  src,
  scene,
  style: s,
  update,
  onPlay,
  onReady,
  loading,
  issue,
  onError,
  seek,
  trackTab,
  mapTab,
  togglePlay,
  hidden,
  setHidden,
  onFile,
  showInfo,
}) {
  const stage = useRef(),
    canvas = useRef()
  const [dimensions, setDimensions] = useState([800, 450])
  const [drag, setDrag] = useState(null)
  const [w, h] = dimensions
  useLayoutEffect(() => {
    const resize = () => {
      const el = stage.current,
        aspect = meta.width / meta.height || 16 / 9
      const width = Math.min(el.clientWidth, el.clientHeight * aspect)
      if (width > 0) setDimensions([width, width / aspect])
    }
    const observer = new ResizeObserver(resize)
    observer.observe(stage.current)
    resize()
    return () => observer.disconnect()
  }, [meta.width, meta.height])
  const ref = useRef()
  ref.current = { s, scene, hidden, dimensions, loading }
  const draw = () => {
    if (!canvas.current) return
    const v = video.current,
      el = canvas.current
    const {
      s,
      scene,
      hidden,
      dimensions: [w, h],
      loading,
    } = ref.current
    const k = Math.min(devicePixelRatio || 1, 2.4, 2400 / w)
    const width = Math.round(w * k),
      height = Math.round(h * k)
    if (el.width !== width) el.width = width
    if (el.height !== height) el.height = height
    const c = el.getContext('2d')
    c.clearRect(0, 0, width, height)
    if (!hidden && !loading) scene(c, width, height, v.currentTime || 0, s, v.readyState >= 2 ? v : null)
  }
  useLayoutEffect(draw, [s, scene, hidden, dimensions, loading, src])
  useEffect(() => {
    const v = video.current
    let frame = 0,
      last = 0,
      raf = 0
    const tick = (ts) => {
      if (ts - last > 1000 / 48) {
        draw()
        last = ts
      }
      frame = v.requestVideoFrameCallback(tick)
    }
    const fallback = () => {
      draw()
      if (!v.paused) raf = requestAnimationFrame(fallback)
    }
    if (v.requestVideoFrameCallback) frame = v.requestVideoFrameCallback(tick)
    else v.addEventListener('play', fallback)
    for (const ev of ['seeked', 'seeking', 'loadeddata', 'pause']) v.addEventListener(ev, draw)
    return () => {
      v.cancelVideoFrameCallback?.(frame)
      cancelAnimationFrame(raf)
      v.removeEventListener('play', fallback)
      for (const ev of ['seeked', 'seeking', 'loadeddata', 'pause']) v.removeEventListener(ev, draw)
    }
  }, [src])
  const zoomRef = useRef()
  zoomRef.current = { s, update }
  useEffect(() => {
    const node = stage.current
    const wheel = (e) => {
      if (!e.target.closest('[aria-label="Переместить карту"]') || e.ctrlKey) return
      e.preventDefault()
      const { s, update } = zoomRef.current
      const k = Math.exp(clamp(-e.deltaY * 0.0025, -0.35, 0.35))
      update(
        s.follow ? { span: clamp(s.span / k, 20, 20000) } : { zoom: clamp(s.zoom * k, 25, 600) },
        'wheel',
      )
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  }, [])
  const boxes = layout(w, h, s)
  const down = (e, key, resize = false) => {
    const orbit = key === 'map' && !resize && (e.button === 2 || e.altKey)
    if (e.button !== 0 && !orbit) return
    e.stopPropagation()
    e.preventDefault()
    const { x, y, w: bw, h: bh } = boxes[key]
    const ox = e.clientX,
      oy = e.clientY
    const property = key === 'map' ? ['x', 'y', 'size'] : ['dataX', 'dataY', 'dataSize']
    setDrag(key)
    const move = (ev) => {
      const dx = ev.clientX - ox,
        dy = ev.clientY - oy
      if (orbit) {
        update(
          {
            view3d: true,
            bearing: wrap(s.bearing + (dx * 180) / Math.max(120, bw)),
            tilt: clamp(s.tilt - (dy * 90) / Math.max(120, bh), 0, 70),
          },
          'orbit',
        )
      } else if (resize) {
        const scale = 1 + (dx * bw + dy * bh) / (bw * bw + bh * bh)
        const size = clamp(s[property[2]] * scale, key === 'map' ? 10 : 50, key === 'map' ? 75 : 220)
        const k = size / s[property[2]]
        update(
          {
            [property[2]]: size,
            [property[0]]: clamp((x * 100) / Math.max(1, w - bw * k), 0, 100),
            [property[1]]: clamp((y * 100) / Math.max(1, h - bh * k), 0, 100),
          },
          'drag',
        )
      } else {
        const snap = (n) => (Math.abs(n - 50) < 1 ? 50 : clamp(n, 0, 100))
        update(
          {
            [property[0]]: snap(((x + dx) * 100) / Math.max(1, w - bw)),
            [property[1]]: snap(((y + dy) * 100) / Math.max(1, h - bh)),
          },
          'drag',
        )
      }
    }
    const end = () => {
      setDrag(null)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  const gps = !!meta.points.length
  const gpsAt = Math.max(0, (meta.points[0]?.t || 0) - s.offset)
  const base = import.meta.env.BASE_URL
  return (
    <>
      <div className="fileBar">
        <button className="filename" onClick={onFile} title="Сменить видео">
          <FileVideo size={16} />
          <span>{meta.name}</span>
        </button>
        {meta.demo && (
          <button className="demoBadge" onClick={showInfo} title="О демонстрационном ролике">
            Демо
          </button>
        )}
        <span className="resolution">
          {meta.width} × {meta.height}
          {meta.fps ? '  ·  ' + +meta.fps.toFixed(2) + ' fps' : ''}
        </span>
        <div className="spacer" />
        {loading ? (
          <span className="fileStatus">
            <LoaderCircle size={14} className="spin" />
            Читаю данные
          </span>
        ) : (
          <>
            <button
              className={'fileStatus' + (!gps ? ' warn' : '')}
              onClick={gps && gpsAt > 3 ? () => seek(gpsAt) : trackTab}
              title={gps ? 'Маршрут и синхронизация' : 'Добавить трек'}
            >
              {gps ? <Satellite size={15} /> : <MapPinOff size={15} />}
              {gps ? (gpsAt > 3 ? 'GPS с ' + formatTime(gpsAt) : 'GPS') : 'Нет GPS'}
            </button>
            {meta.hasGyro && (
              <button className="fileStatus gyro" onClick={mapTab} title="Настроить движение карты">
                <Orbit size={15} />
                Гироскоп
              </button>
            )}
          </>
        )}
        <div className="divider" />
        <IconButton
          label={hidden ? 'Показать наложение' : 'Скрыть наложение (H)'}
          active={hidden}
          icon={hidden ? EyeOff : Eye}
          size={17}
          onClick={() => setHidden(!hidden)}
        />
      </div>
      <div className="stage" ref={stage}>
        <div className="frame" style={{ width: w, height: h }}>
          <video
            playsInline
            preload="auto"
            src={src || undefined}
            poster={meta.demo ? base + 'preview.jpg' : undefined}
            ref={video}
            onClick={togglePlay}
            onLoadedMetadata={onReady}
            onError={onError}
            onPlay={() => onPlay(true)}
            onPause={() => onPlay(false)}
          />
          {issue && (
            <div className="issue">
              <TriangleAlert size={27} />
              <h3>Видео не воспроизводится</h3>
              <p>{issue}</p>
              <button className="secondary" onClick={onFile}>
                Другое видео
              </button>
            </div>
          )}
          <canvas className="overlay" ref={canvas} />
          {hidden && (
            <button className="hiddenLabel" onClick={() => setHidden(false)}>
              Оригинал · показать карту
            </button>
          )}
          {!hidden &&
            !loading &&
            ['map', 'data'].map((key) => {
              const box = boxes[key]
              if (!box) return null
              return (
                <div
                  key={key}
                  className={'hitbox ' + (drag === key ? 'dragging' : '')}
                  onPointerDown={(e) => down(e, key)}
                  onContextMenu={(e) => {
                    if (key === 'map') e.preventDefault()
                  }}
                  onDoubleClick={() => key === 'map' && mapTab()}
                  style={{
                    left: box.x,
                    top: box.y,
                    width: box.w,
                    height: box.h,
                    borderRadius: Math.min(16, box.r),
                  }}
                  aria-label={key === 'map' ? 'Переместить карту' : 'Переместить показатели'}
                >
                  <div className="handle" onPointerDown={(e) => down(e, key, true)} />
                </div>
              )
            })}
        </div>
      </div>
    </>
  )
}
