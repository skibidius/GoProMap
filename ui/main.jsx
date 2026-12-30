import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react'
import { useUpdates } from './updates.mjs'
import { createRoot } from 'react-dom/client'
import {
  FolderOpen,
  Share,
  RefreshCw,
  Undo2,
  Redo2,
  Download,
  ChevronDown,
  CircleHelp,
  X,
  Upload,
  FileVideo,
  Film,
} from 'lucide-react'
import { Appearance, FileSummary } from './Toolbar'
import { Library, useLibrary } from './Library'
import { useElevation, ReliefConsent } from './Elevation'
import { Inspector } from './Inspector'
import { Timeline } from './Timeline'
import { Preview } from './Preview'
import { IconButton, Modal } from './common'
import { ExportDialog } from './ExportDialog'
import { Help, Presets, DrawRoute, MapConsent } from './Dialogs'
import { clamp, timedRoute } from '../lib/track.mjs'
import { defaults, formatTime } from '../lib/style.mjs'
import { createScene } from '../lib/overlay.mjs'
import { fetchMap, tilePlan } from '../lib/maps.mjs'
import { makeDemo, demoMap } from '../lib/demo.mjs'
import { telemetryWorker } from '../lib/workers.mjs'
import { styleAt, updateKey, keyAt } from '../lib/keyframes.mjs'
import { filterGPS } from '../lib/gps.mjs'
import { save, basename, readGPX, trackFile } from '../lib/files.mjs'
import './app.css'
import './styles/compact.css'

const demo = makeDemo()
const base = import.meta.env.BASE_URL
const initial = { ...demo }
const demoStyle = { ...defaults, base: 'vector' }
function useHistory() {
  const [s, set] = useState(demoStyle),
    past = useRef([]),
    future = useRef([]),
    ref = useRef(s),
    last = useRef({})
  const update = useCallback((patch, kind) => {
    const feature = kind || Object.keys(patch).join('-'),
      now = performance.now()
    const before = ref.current
    if (typeof patch === 'function') patch = patch(before)
    if (kind === 'init') {
      past.current = []
      future.current = []
    } else if (kind !== 'undo' && kind !== 'redo') {
      if (
        feature !== last.current.feature ||
        now - last.current.time > 350 ||
        Object.keys(patch).length > 4
      ) {
        past.current = [...past.current.slice(-69), before]
      }
      future.current = []
    }
    last.current = { feature, time: now }
    ref.current = { ...before, ...patch }
    set(ref.current)
  }, [])
  const undo = () => {
    if (past.current.length) {
      future.current.push(ref.current)
      update(past.current.pop(), 'undo')
    }
  }
  const redo = () => {
    if (future.current.length) {
      past.current.push(ref.current)
      update(future.current.pop(), 'redo')
    }
  }
  return { s, update, undo, redo, canUndo: !!past.current.length, canRedo: !!future.current.length }
}

function App() {
  const updates = useUpdates()
  const { s: settings, update: commit, undo, redo, canUndo, canRedo } = useHistory()
  const [parked, setParked] = useState(0)
  const s = useMemo(() => styleAt(settings, parked), [settings, parked])
  const [source, setSource] = useState(initial),
    [file, setFile] = useState(null),
    [src, setSrc] = useState(base + 'alps.mp4')
  const [custom, setExternal] = useState(null),
    [filterMode, setFilter] = useState('sport'),
    [fitGPX, setFit] = useState(false)
  const [trim, setTrim] = useState([0, 25]),
    [playing, setPlaying] = useState(false),
    [hidden, setHidden] = useState(false)
  const [modal, setModal] = useState(''),
    [notice, setNotice] = useState(''),
    [drag, setDrag] = useState(false)
  const [tab, setTab] = useState('style'),
    [more, setMore] = useState(false),
    [issue, setIssue] = useState('')
  const [fullscreen, setFullscreen] = useState(false),
    [loading, setLoading] = useState(false)
  const [mapAllowed, setMapAllowed] = useState(false),
    [tiles, setTiles] = useState(null),
    [vector, setVector] = useState('')
  const [reload, setReload] = useState(0)
  const [busySensor, setBusySensor] = useState(false)
  const sensors = (sensor) => {
    if (!file || busySensor) return
    setBusySensor(true)
    const worker = telemetryWorker()
    const finish = () => {
      worker.terminate()
      setBusySensor(false)
    }
    worker.onmessage = ({ data }) => {
      if (data.blob) save(data.blob, basename(file.name) + '-' + sensor + '.csv')
      else notify(data.error || 'Измерения недоступны')
      finish()
    }
    worker.onerror = () => {
      notify('Ошибка чтения датчика')
      finish()
    }
    worker.postMessage({ file, sensor })
  }
  const lib = useLibrary(),
    folderRef = useRef()
  const video = useRef(),
    openRef = useRef(),
    gpxRef = useRef(),
    work = useRef(),
    toast = useRef(),
    player = useRef()
  useEffect(() => {
    const v = video.current,
      remember = () => setParked(v.currentTime)
    v.addEventListener('pause', remember)
    v.addEventListener('seeked', remember)
    return () => {
      v.removeEventListener('pause', remember)
      v.removeEventListener('seeked', remember)
    }
  }, [])
  const update = (patch, kind) => {
    if (kind === 'init') return commit({ ...patch, keys: [] }, kind)
    if (settings.keys?.length && !Object.hasOwn(patch, 'keys')) {
      const t = video.current?.currentTime || 0
      const next = updateKey(settings, t, patch)
      if (next.keys) {
        video.current.pause()
        setParked(t)
      }
      return commit(next, kind)
    }
    commit(patch, kind)
  }
  const keyframe = () => {
    const v = video.current
    v.pause()
    setParked(v.currentTime)
    const idx = keyAt(settings.keys, v.currentTime)
    if (idx === -1) {
      commit(updateKey(settings, v.currentTime, {}, true), 'key')
      if (!settings.keys?.length)
        notify(
          'Добавлен ключевой кадр. Перемотайте и измените размер, положение или масштаб карты — следующий ключ сохранится автоматически.',
        )
    } else {
      const keys = settings.keys.filter((_, i) => i !== idx)
      commit({ ...styleAt(settings, v.currentTime), keys }, 'key')
    }
  }
  const clearKeys = () => commit({ ...styleAt(settings, video.current.currentTime), keys: [] }, 'clear')
  const gps = useMemo(
    () => (filterMode === 'sport' || !source.raw ? source.points : filterGPS(source.raw, filterMode)),
    [source, filterMode],
  )
  const [imageMap, setImageMap] = useState(null)
  const track = useMemo(
    () => ({
      ...source,
      relative: custom?.relative,
      points: custom ? timedRoute(custom.raw, source.duration, fitGPX) : gps,
    }),
    [source, custom, fitGPX, gps],
  )
  const notify = useCallback((text) => {
    setNotice(text)
    clearTimeout(toast.current)
    toast.current = setTimeout(() => setNotice(''), 5500)
  }, [])
  const demoTrack = !!source.demo && !custom
  const elevation = useElevation(track.points, demoTrack, settings, notify, update)
  const meta = useMemo(() => ({ ...track, dem: elevation.dem, imageMap }), [track, elevation.dem, imageMap])
  const paint = useMemo(() => createScene(meta, tiles), [meta, tiles])
  const enableRelief = () => {
    update({ relief: true, map: true, base: s.base === 'none' ? 'contours' : s.base })
  }
  const requestRelief = (value) => {
    if (!value) return update({ relief: false })
    if (!track.points.length || track.relative) return notify('Для рельефа нужен трек с координатами.')
    if (!demoTrack && !elevation.allowed) return open('relief')
    enableRelief()
  }
  const plan = useMemo(
    () =>
      !meta.relative && meta.points.length && (demoTrack || mapAllowed) && s.base === 'vector'
        ? demoTrack
          ? { key: 'demo' }
          : tilePlan(meta.points, s)
        : null,
    [meta.points, meta.relative, demoTrack, mapAllowed, s.base, s.follow, s.span, s.tilt, s.zoom, reload],
  )
  useEffect(() => {
    if (!plan) {
      setTiles(null)
      setVector('')
      return
    }
    const controller = new AbortController()
    setVector('Загрузка карты…')
    const timer = setTimeout(
      async () => {
        try {
          const data =
            plan.key === 'demo'
              ? await demoMap(controller.signal)
              : await fetchMap(plan, () => {}, controller.signal)
          if (!controller.signal.aborted) {
            setTiles(data)
            setVector('')
          }
        } catch {
          if (controller.signal.aborted) return
          setTiles(null)
          setVector('Не удалось загрузить карту')
          update({ base: 'contours' })
          notify('Карта недоступна. Включён локальный фон, можно повторить загрузку.')
        }
      },
      plan.key === 'demo' ? 0 : 320,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [plan?.key, reload])
  useEffect(
    () => () => {
      if (src.startsWith('blob:')) URL.revokeObjectURL(src)
    },
    [src],
  )
  const seek = useCallback((t) => {
    const v = video.current
    if (v && Number.isFinite(t))
      v.currentTime = clamp(t, 0, Number.isFinite(v.duration) ? v.duration : 999999)
  }, [])
  const togglePlay = () => {
    const v = video.current
    if (!v || issue) return
    if (!v.paused) v.pause()
    else {
      if (v.currentTime >= trim[1] - 0.02 || v.currentTime < trim[0]) v.currentTime = trim[0]
      v.play().catch(() => notify('Не удалось запустить видео. Проверьте поддержку кодека.'))
    }
  }
  const open = (name) => {
    video.current?.pause()
    setMore(false)
    setModal(name)
  }
  const close = () => setModal('')
  const onFile = () => {
    setMore(false)
    openRef.current.click()
  }
  const onFolder = () => {
    setMore(false)
    folderRef.current.click()
  }
  const loadMany = async (inputs) => {
    const clips = [...inputs].filter((f) => /\.(mp4|mov|webm|m4v|lrv)$/i.test(f.name))
    if (!clips.length) {
      if (inputs[0]?.name.match(/\.gpx$/i)) return loadGPX(inputs[0])
      notify('Нет видео в выбранных файлах')
      return
    }
    if (clips.length === 1) {
      close()
      return load(clips[0])
    }
    lib.replace(clips.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))
    open('library')
  }
  const onGPX = () => {
    setMore(false)
    gpxRef.current.click()
  }
  const reset = () => update({ ...(demoTrack ? demoStyle : defaults), relief: demoTrack, keys: [] })
  const requestMap = () => {
    if (meta.relative)
      return notify('Условная схема не привязана к местности. Укажите координаты при рисовании пути.')
    if (!meta.points.length) return notify('Для карты нужен маршрут.')
    if (!mapAllowed && !demoTrack) open('map')
    else {
      update({ map: true, base: 'vector' })
      setReload((n) => n + 1)
    }
  }
  const full = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
      return
    }
    if (fullscreen) {
      setFullscreen(false)
      return
    }
    try {
      await player.current.requestFullscreen()
    } catch {
      setFullscreen(true)
    }
  }
  useEffect(() => {
    const change = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])
  const setCustom = (next) => {
    setFit(false)
    setExternal(next)
    const has = !!(next || gps.length)
    const first = gps.find((p) => p.timestamp)
    const trackTime = next?.raw[0]?.timestamp
    const difference = first && trackTime ? (first.timestamp - trackTime) / 1000 - first.t : 0
    const last = next?.raw.at(-1)?.timestamp
    const offset =
      first && trackTime && last && difference >= -meta.duration && difference < (last - trackTime) / 1000
        ? Math.round(difference * 10) / 10
        : 0
    update(
      {
        offset,
        metrics: has
          ? ['speed', next && !next.raw.some((p) => p.alt != null) ? 'distance' : 'alt']
          : ['roll', 'g'],
        map: true,
        base: ['vector', 'image'].includes(s.base) ? 'paper' : s.base,
        relief: false,
      },
      'init',
    )
    setMapAllowed(false)
    elevation.reset()
    setImageMap(null)
    setTiles(null)
    setTab('path')
    setHidden(false)
  }
  const loadGPX = async (input) => {
    try {
      if (input.size > 32000000) throw Error('Выберите GPX до 32 МБ')
      const data = readGPX(await input.text())
      timedRoute(data.raw, meta.duration)
      setCustom({ ...data, name: input.name })
      notify('Загружено точек — ' + data.raw.length)
    } catch (error) {
      notify(error.message)
    }
  }
  const load = async (input) => {
    if (!input) return
    if (input.name.match(/\.gpx$/i)) return loadGPX(input)
    if (!input.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|lrv)$/i.test(input.name))
      return notify('Выберите видео MP4, MOV, WebM или маршрут GPX')
    video.current.pause()
    work.current?.terminate()
    setMore(false)
    setIssue('')
    setLoading(true)
    setPlaying(false)
    setFile(input)
    setSrc(URL.createObjectURL(input))
    setExternal(null)
    setFilter('sport')
    setMapAllowed(false)
    elevation.reset()
    setImageMap(null)
    setTiles(null)
    setHidden(false)
    setFit(false)
    const empty = {
      name: input.name,
      points: [],
      motion: [],
      width: 1280,
      height: 720,
      duration: 1,
      hasAudio: true,
    }
    setSource(empty)
    setTrim([0, 1])
    const worker = (work.current = telemetryWorker())
    const done = (info, error) => {
      if (work.current !== worker) return
      worker.terminate()
      const m = info || empty
      setSource((prev) => ({
        ...prev,
        ...m,
        width: prev.ready ? prev.width : m.width || prev.width,
        height: prev.ready ? prev.height : m.height || prev.height,
        duration: prev.ready ? prev.duration : m.duration || prev.duration,
        fps: m.fps || prev.fps,
        hasAudio: m.codec ? m.hasAudio : prev.hasAudio,
      }))
      if (m.duration > 1) setTrim([0, m.duration])
      const has = m.points.length > 0
      const style = {
        offset: 0,
        base: ['vector', 'image'].includes(s.base) ? 'paper' : s.base,
        relief: false,
        hideLost: false,
        metrics: has
          ? ['speed', m.points.some((p) => p.alt != null) ? 'alt' : 'distance']
          : m.hasGyro
            ? ['roll', 'g']
            : ['time'],
        graphField: has ? 'speed' : 'roll',
        orientation: s.orientation === 'camera' && !m.hasGyro ? 'north' : s.orientation,
        map: has || !!m.hasGyro,
        horizon: true,
      }
      update(style, 'init')
      if (has) {
        const at = m.points[0].t
        if (at > 2) {
          seek(at + 0.5)
          notify(
            'Первый участок GPS начинается в ' +
              formatTime(at) +
              '. Превью перемотано, границы экспорта не изменены.',
          )
        } else notify('GPS загружен · ' + m.points.length + ' точек')
      } else {
        setTab('path')
        notify(
          (error ? 'Встроенный трек не прочитан. ' : 'Нет надёжного GPS. ') +
            (m.hasGyro ? 'Показан наклон камеры. ' : '') +
            'Можно добавить GPX или нарисовать путь.',
        )
      }
      setLoading(false)
    }
    worker.onmessage = ({ data }) => {
      if (data.result || data.error) done(data.result, data.error)
    }
    worker.onerror = () => done(null, true)
    worker.postMessage(input)
  }
  const loadDemo = () => {
    work.current?.terminate()
    setLoading(false)
    setMore(false)
    setIssue('')
    setHidden(false)
    setMapAllowed(false)
    elevation.reset()
    setImageMap(null)
    setFile(null)
    setSource(initial)
    setSrc(base + 'alps.mp4')
    setTrim([0, 25])
    setExternal(null)
    setTab('style')
    update({ ...demoStyle }, 'init')
    if (!file) seek(12.9)
  }
  const ready = (e) => {
    const v = e.currentTarget
    if (!v.videoWidth || !Number.isFinite(v.duration)) return
    const duration = v.duration
    setSource((prev) => ({ ...prev, ready: true, duration, width: v.videoWidth, height: v.videoHeight }))
    setTrim([0, duration])
    if (!file) seek(12.9)
  }
  const info = (data) =>
    setSource((prev) => {
      if (!prev.demo && (!prev.codec || !prev.fps))
        return { ...prev, fps: data.fps || prev.fps, hasAudio: data.hasAudio }
      return prev
    })
  const snapshot = (transparent = false) => {
    const v = video.current
    if (!transparent && v.readyState < 2) return notify('Кадр ещё не готов')
    const el = document.createElement('canvas')
    el.width = meta.width
    el.height = meta.height
    const c = el.getContext('2d')
    if (!transparent) c.drawImage(v, 0, 0, el.width, el.height)
    paint(c, el.width, el.height, v.currentTime, s, transparent ? null : el)
    el.toBlob((blob) => {
      if (!blob) return notify('Не удалось создать PNG')
      save(
        blob,
        basename(meta.name) +
          '-' +
          (transparent ? 'overlay' : 'frame') +
          '-' +
          Math.round(v.currentTime * 1000) +
          '.png',
      )
    })
  }
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        setMore(false)
        if (fullscreen && !document.fullscreenElement) setFullscreen(false)
      }
      if (modal || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      const cmd = e.metaKey || e.ctrlKey
      const v = video.current
      if (cmd && e.code === 'KeyZ') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (cmd && e.code === 'KeyO') {
        e.preventDefault()
        onFile()
      } else if (cmd || e.altKey) return
      else if (e.code === 'Space') {
        e.preventDefault()
        togglePlay()
      } else if (e.code === 'KeyF') full()
      else if (e.code === 'KeyK') keyframe()
      else if (e.code === 'KeyH') setHidden(!hidden)
      else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
        e.preventDefault()
        seek(v.currentTime * 1 + (e.code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 / (meta.fps || 30) : 5))
      } else if (e.code === 'KeyI' && v.currentTime < trim[1] - 0.1) setTrim([v.currentTime, trim[1]])
      else if (e.code === 'KeyO' && v.currentTime > trim[0] + 0.1) setTrim([trim[0], v.currentTime])
      else if (e.key === '?') open('help')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const noExport =
    loading || (elevation.busy && s.map) || (s.base === 'vector' && s.map && (!tiles || !!vector))
  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault()
        if (!modal) setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (!modal) loadMany(e.dataTransfer.files)
      }}
    >
      <header className="top">
        <div className="brand">
          <img src={base + 'mark.svg?v=2'} alt="" />
          <span>GoProMap</span>
        </div>
        <span className="divider" />
        <div className="import">
          <button className="openBtn" aria-label="Открыть видео" onClick={onFile}>
            <FolderOpen size={17} />
            <span>Открыть видео</span>
          </button>
          <IconButton icon={ChevronDown} size={15} label="Другие источники" onClick={() => setMore(!more)} />
          {more && (
            <>
              <div className="backdrop" onClick={() => setMore(false)} />
              <div className="pop">
                <button onClick={onFile}>
                  <FileVideo size={16} />
                  Видео с устройства
                </button>
                <button onClick={onFolder}>
                  <FolderOpen size={16} />
                  Открыть папку
                </button>
                {lib.files.length > 0 && (
                  <button onClick={() => open('library')}>
                    <Film size={16} />
                    Клипы · {lib.files.length}
                  </button>
                )}
                <button onClick={onGPX}>
                  <Upload size={16} />
                  Импорт трека GPX
                </button>
                <button className="compactHelp" onClick={() => open('help')}>
                  <CircleHelp size={16} />
                  Справка и обновления
                </button>
                <button onClick={loadDemo}>
                  <Film size={16} />
                  Открыть демо
                </button>
              </div>
            </>
          )}
        </div>
        {lib.files.length > 0 && (
          <button className="libraryBtn" title="Все клипы" onClick={() => open('library')}>
            <Film size={15} />
            <span>Клипы</span>
            {lib.files.length}
          </button>
        )}
        <FileSummary
          {...{ meta, loading, seek, setTab, onFile }}
          offset={s.offset}
          showInfo={() => open('help')}
        />
        <div className="spacer" />
        {updates.available && (
          <button
            className="releaseBtn"
            onClick={() => open('update')}
            aria-label="Доступно обновление"
            title="Доступно обновление"
          >
            <RefreshCw size={15} />
            <span>Обновить</span>
          </button>
        )}
        <div className="history">
          <IconButton icon={Undo2} label="Отменить (⌘/Ctrl Z)" onClick={undo} disabled={!canUndo} />
          <IconButton icon={Redo2} label="Повторить (⌘/Ctrl Shift Z)" onClick={redo} disabled={!canRedo} />
        </div>
        <span className="divider" />
        <Appearance />
        <IconButton
          className="helpButton"
          icon={CircleHelp}
          label="Справка и горячие клавиши"
          size={19}
          onClick={() => open('help')}
        />
        <button className="primary exportBtn" onClick={() => open('export')} disabled={noExport}>
          <Share size={16} />
          Экспорт
        </button>
      </header>
      <main>
        <div className={'editor' + (fullscreen ? ' fullscreen' : '')} ref={player}>
          <Preview
            {...{ video, meta, src, loading, update, onFile, issue, hidden, setHidden, togglePlay, seek }}
            scene={paint}
            style={s}
            onPlay={setPlaying}
            onReady={ready}
            onError={() =>
              setIssue(
                'Попробуйте Chrome с аппаратным ускорением. Если телеметрия доступна, можно экспортировать прозрачный слой.',
              )
            }
            mapTab={() => setTab('3d')}
          />
          <Timeline
            {...{
              video,
              meta,
              trim,
              setTrim,
              seek,
              togglePlay,
              playing,
              fullscreen,
              keyframe,
              hidden,
              setHidden,
            }}
            keys={s.keys}
            onFull={full}
            file={file}
            snapshot={() => snapshot(false)}
            updateInfo={info}
            offset={s.offset}
            onTrack={onGPX}
            disabled={!!issue}
          />
        </div>
        <Inspector
          {...{
            tab,
            setTab,
            s,
            update,
            meta,
            onGPX,
            custom,
            setCustom,
            filterMode,
            seek,
            vector,
            requestMap,
            tiles,
            requestRelief,
            elevation,
            reset,
            fitGPX,
            sensors,
            busySensor,
          }}
          keyframe={keyframe}
          clearKeys={clearKeys}
          parked={parked}
          setFitGPX={(fit) => {
            setFit(fit)
            update({ offset: 0 })
          }}
          setFilterMode={setFilter}
          showPresets={() => open('presets')}
          selectSpan={(span) => {
            video.current.pause()
            setTrim(span)
            seek(span[0])
            notify('Для экспорта выбран участок с GPS · ' + formatTime(span[1] - span[0], 1))
          }}
          onTrack={() => open('draw')}
          downloadTrack={() => open('track')}
        />
      </main>
      <input
        type="file"
        id="video-input"
        multiple
        hidden
        ref={openRef}
        accept="video/*,.MP4,.MOV,.LRV"
        onChange={(e) => {
          loadMany(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        type="file"
        id="folder-input"
        ref={folderRef}
        hidden
        multiple
        webkitdirectory=""
        onChange={(e) => {
          loadMany(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        type="file"
        id="gpx-input"
        hidden
        ref={gpxRef}
        accept=".gpx,application/gpx+xml"
        onChange={(e) => {
          if (e.target.files[0]) loadGPX(e.target.files[0])
          e.target.value = ''
        }}
      />
      {drag && (
        <div className="drop">
          <Upload size={42} />
          Перетащите видео или GPX сюда
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
          <IconButton label="Скрыть" icon={X} size={15} onClick={() => setNotice('')} />
        </div>
      )}
      {modal === 'library' && (
        <Library
          lib={lib}
          current={file}
          close={close}
          choose={onFolder}
          open={(f) => {
            close()
            if (f !== file) load(f)
          }}
        />
      )}
      {modal === 'help' && <Help updates={updates} next={() => open('update')} close={close} />}
      {modal === 'update' && (
        <Modal title="Доступно обновление" close={close}>
          <p>
            Новая версия готова. После перезагрузки текущий монтаж закроется. Если вы ещё работаете с видео,
            обновите редактор позже.
          </p>
          <div className="splitBtns">
            <button className="secondary" onClick={close}>
              Позже
            </button>
            <button className="primary" onClick={updates.apply}>
              <RefreshCw size={15} />
              Обновить
            </button>
          </div>
        </Modal>
      )}
      {modal === 'relief' && (
        <ReliefConsent
          close={close}
          accept={() => {
            elevation.allow(true)
            enableRelief()
            close()
          }}
        />
      )}
      {modal === 'map' && (
        <MapConsent
          close={close}
          accept={() => {
            setMapAllowed(true)
            update({ map: true, base: 'vector' })
            close()
          }}
        />
      )}
      {modal === 'draw' && (
        <DrawRoute
          meta={meta}
          tiles={tiles}
          close={close}
          apply={(data) => {
            setCustom(data)
            close()
          }}
        />
      )}
      {modal === 'presets' && (
        <Presets
          s={s}
          close={close}
          apply={(next) => {
            const ask = next.base === 'vector' && !demoTrack && (!mapAllowed || meta.relative)
            update({
              ...next,
              keys: [],
              relief: next.relief && (demoTrack || elevation.allowed),
              offset: s.offset,
              base: ask || (next.base === 'image' && !imageMap) ? 'contours' : next.base,
            })
            if (ask && meta.points.length && !meta.relative) open('map')
            else close()
          }}
        />
      )}
      {modal === 'track' && (
        <Modal title="Сохранить маршрут" close={close}>
          <p>
            Файл будет содержать координаты {meta.demo ? 'демонстрационного маршрута' : 'трека'}. CSV также
            включает скорость, расстояние и время относительно начала трека.
          </p>
          <div className="splitBtns">
            {['gpx', 'csv'].map((fmt) => (
              <button
                key={fmt}
                className="secondary"
                onClick={() => {
                  save(trackFile(meta.points, fmt), basename(meta.name) + '.' + fmt)
                  close()
                }}
              >
                <Download size={16} />
                {fmt.toUpperCase()}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {modal === 'export' && (
        <ExportDialog
          {...{ meta, s, update, trim, setTrim, tiles, issue, snapshot, close, hidden }}
          file={file}
        />
      )}
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
