import React, { useEffect, useRef, useState } from 'react'
import { Check, Download, LoaderCircle, Film, TriangleAlert, Square, LockKeyhole } from 'lucide-react'
import { Modal, Segments, Select, Switch } from './common'
import { basename, save, formatSize } from '../lib/files.mjs'
import { formatTime } from '../lib/style.mjs'
import { clamp } from '../lib/track.mjs'
import { CreditSwitch } from './Credits'
import { encoderWorker } from '../lib/workers.mjs'

const presets = [
  [720, 'HD · 720p'],
  [1080, 'Full HD · 1080p'],
  [1440, 'QHD · 1440p'],
  [2160, '4K · 2160p'],
]
export function ExportDialog({
  meta,
  s,
  update,
  trim,
  setTrim,
  tiles,
  file,
  close,
  issue,
  snapshot,
  hidden,
}) {
  const edge = Math.min(meta.width, meta.height)
  const [mode, setMode] = useState(issue ? 'alpha' : 'video')
  const [res, setRes] = useState(edge <= 1080 ? 0 : 1080),
    [fps, setFps] = useState(meta.fps > 30.1 ? '30' : '0')
  const [codec, setCodec] = useState('avc'),
    [quality, setQuality] = useState('std'),
    [audio, setAudio] = useState(!!meta.hasAudio)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [progress, setProgress] = useState(null)
  const [cancelling, setCancelling] = useState(false),
    [done, setDone] = useState(null),
    [transparent, setTransparent] = useState(false)
  const worker = useRef(),
    name = useRef(),
    demo = useRef()
  const scale = res ? Math.min(1, res / edge) : 1
  const width = Math.round((meta.width * scale) / 2) * 2,
    height = Math.round((meta.height * scale) / 2) * 2
  const frameRate = Number(fps) || meta.fps || 30
  const outputCodec = mode === 'alpha' ? 'vp9' : codec
  const bitrate = Math.round(
    width *
      height *
      frameRate *
      { low: 0.077, std: 0.162, high: 0.29 }[quality] *
      (outputCodec === 'hevc' ? 0.7 : 1),
  )
  const estimate = ((trim[1] - trim[0]) * (bitrate + (audio ? 192000 : 0))) / 8
  const webm = outputCodec === 'vp9'
  const extension = webm ? '.webm' : '.mp4'
  useEffect(() => {
    const warn = (e) => {
      if (busy) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])
  useEffect(
    () => () => {
      worker.current?.terminate()
    },
    [],
  )
  const cancel = () => {
    if (!worker.current) return
    setCancelling(true)
    worker.current.postMessage({ cancel: true })
  }
  const run = async () => {
    setError('')
    if (mode === 'png') {
      snapshot(transparent)
      close()
      return
    }
    const opts = {
      start: trim[0],
      end: trim[1],
      width,
      height,
      fps: frameRate,
      mode,
      bitrate,
      codec: outputCodec,
      audio,
    }
    name.current = basename(meta.name) + (mode === 'alpha' ? '-overlay' : '-map') + extension
    let fileHandle
    setBusy(true)
    setProgress(null)
    setCancelling(false)
    try {
      if (window.showSaveFilePicker) {
        const mime = webm ? 'video/webm' : 'video/mp4'
        fileHandle = await window.showSaveFilePicker({
          suggestedName: name.current,
          types: [{ description: webm ? 'WebM' : 'MPEG-4', accept: { [mime]: [extension] } }],
        })
        if (fileHandle.name.toLowerCase() === meta.name.toLowerCase())
          throw Error('Для результата выберите имя, отличное от исходного видео.')
      }
      if (!file && mode !== 'alpha' && !demo.current) {
        const r = await fetch(import.meta.env.BASE_URL + 'alps.mp4')
        if (!r.ok) throw Error('Демо временно недоступно')
        demo.current = await r.blob()
      }
      const w = (worker.current = encoderWorker())
      const finish = () => {
        w.terminate()
        worker.current = null
        setBusy(false)
        setCancelling(false)
      }
      w.onerror = (e) => {
        setError(e.message || 'Ошибка запуска WebCodecs')
        finish()
      }
      w.onmessage = ({ data }) => {
        if (data.type === 'progress') {
          setProgress(data)
          return
        }
        if (data.type === 'error') setError(data.message)
        if (data.type === 'done') {
          if (data.blob) save(data.blob, name.current)
          setDone({ ...data, name: fileHandle?.name || name.current })
          if (data.temp)
            setTimeout(async () => {
              try {
                const root = await navigator.storage.getDirectory()
                await root.removeEntry(data.temp)
              } catch {}
            }, 180000)
        }
        finish()
      }
      const { raw: _raw, ...renderMeta } = meta
      w.postMessage({
        file: mode === 'alpha' ? null : file || demo.current,
        fileHandle,
        meta: renderMeta,
        s,
        tiles,
        opts,
      })
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message)
      setBusy(false)
    }
  }
  const updateTrim = (e, edge) => {
    const value = Number(e.target.value)
    if (!Number.isFinite(value) || !e.target.value) return
    const t = [...trim]
    t[edge] = edge ? clamp(value, trim[0] + 0.1, meta.duration) : clamp(value, 0, trim[1] - 0.1)
    setTrim(t)
    e.target.value = t[edge].toFixed(2)
  }
  const progressValue = progress?.progress || 0
  return (
    <Modal
      title={done ? 'Экспорт завершён' : busy ? 'Экспорт видео' : 'Экспорт'}
      width={465}
      close={busy ? null : close}
      className="exportDialog"
    >
      {done ? (
        <div className="finish">
          <div className="doneBadge">
            <Check size={30} />
          </div>
          <h3>{done.name}</h3>
          <p>
            {width} × {height} · {done.frames} кадров · {formatSize(done.bytes)}
          </p>
          <CreditSwitch {...{ s, meta, tiles, update }} exporting readOnly onlyMap={mode === 'alpha'} />
          <button className="primary full" onClick={close}>
            Готово
          </button>
        </div>
      ) : busy ? (
        <div className="progress">
          <div className="progressTitle">
            <LoaderCircle className="spin" size={20} />
            {cancelling
              ? 'Останавливаю…'
              : progressValue >= 1
                ? 'Сохраняю файл…'
                : progress
                  ? 'Обрабатываю видео'
                  : 'Подготовка…'}
            <strong>{Math.floor(progressValue * 100)}%</strong>
          </div>
          <progress value={progressValue} max={1} />
          <div className="progressDetails">
            {progress && (
              <>
                {Math.round(progress.frames / progress.elapsed)} кадр/с · {formatSize(progress.bytes)}
                {progressValue > 0.04 &&
                  progressValue < 0.995 &&
                  ' · осталось около ' + formatTime((progress.elapsed * (1 - progressValue)) / progressValue)}
              </>
            )}
          </div>
          <p>Оставьте вкладку открытой до завершения экспорта.</p>
          <button className="secondary full" onClick={cancel} disabled={cancelling}>
            <Square size={13} />
            Отменить экспорт
          </button>
        </div>
      ) : (
        <>
          <Segments
            value={mode}
            change={(v) => {
              setMode(v)
              setError('')
            }}
            options={[
              ['video', 'Видео', null, !!issue],
              ['alpha', 'Слой WebM'],
              ['png', 'Кадр PNG', null, !!issue],
            ]}
          />
          {mode === 'png' ? (
            <>
              <p>
                Сохранить текущий кадр в полном разрешении {meta.width} × {meta.height}.
              </p>
              <Switch label="Только оверлей на прозрачном фоне" value={transparent} change={setTransparent} />
            </>
          ) : (
            <>
              {mode === 'alpha' && (
                <p>
                  Прозрачный слой VP9 без видео и звука для наложения в видеоредакторе. Размытие подложки
                  доступно только при экспорте с видео.
                </p>
              )}
              <div className="exportFields">
                {mode === 'video' && (
                  <Select
                    label="Формат"
                    value={codec}
                    change={setCodec}
                    options={[
                      ['avc', 'MP4 · H.264'],
                      ['hevc', 'MP4 · HEVC'],
                      ['vp9', 'WebM · VP9'],
                    ]}
                  />
                )}
                <Select
                  label="Разрешение"
                  value={res}
                  change={(v) => setRes(+v)}
                  options={[
                    [0, 'Исходное · ' + meta.width + ' × ' + meta.height],
                    ...presets.filter(([h]) => h < edge).reverse(),
                  ]}
                />
                <Select
                  label="Частота кадров"
                  value={fps}
                  change={setFps}
                  options={[
                    ['0', 'Исходная · ' + +(meta.fps || 30).toFixed(2) + ' fps'],
                    ...[60, 30, 25, 24]
                      .filter((f) => f < (meta.fps || 30) - 0.01)
                      .map((f) => [String(f), f + ' fps']),
                  ]}
                />
                <Select
                  label="Качество"
                  value={quality}
                  change={setQuality}
                  options={[
                    ['low', 'Компактное'],
                    ['std', 'Оптимальное'],
                    ['high', 'Высокое'],
                  ]}
                />
                {mode === 'video' && (
                  <Switch
                    label={meta.hasAudio ? 'Сохранить звук' : 'У клипа нет звука'}
                    value={audio}
                    change={setAudio}
                    disabled={!meta.hasAudio}
                  />
                )}
              </div>
              <div className="trimFields">
                <div className="row">
                  <b>Фрагмент</b>
                  <button className="link" onClick={() => setTrim([0, meta.duration])}>
                    Весь ролик
                  </button>
                </div>
                <div className="splitBtns" key={trim.join('/')}>
                  <label>
                    От, сек
                    <input
                      type="number"
                      step=".01"
                      defaultValue={trim[0].toFixed(2)}
                      onBlur={(e) => updateTrim(e, 0)}
                    />
                  </label>
                  <label>
                    До, сек
                    <input
                      type="number"
                      step=".01"
                      defaultValue={trim[1].toFixed(2)}
                      onBlur={(e) => updateTrim(e, 1)}
                    />
                  </label>
                </div>
              </div>
              <div className="outputInfo">
                <Film size={16} />
                {width} × {height} · {formatTime(trim[1] - trim[0], 1)} · ≈ {formatSize(estimate)}
              </div>
            </>
          )}
          <CreditSwitch
            {...{ s, meta, tiles, update }}
            exporting
            onlyMap={mode === 'alpha' || (mode === 'png' && transparent)}
          />
          {hidden && <p>Скрытый в предпросмотре оверлей попадёт в экспорт.</p>}
          {error && (
            <div className="error">
              <TriangleAlert size={16} />
              {error}
            </div>
          )}
          <button className="primary full" onClick={run}>
            <Download size={17} />
            Сохранить {mode === 'png' ? 'PNG' : webm ? 'WebM' : 'MP4'}
          </button>
          <div className="local">
            <LockKeyhole size={13} />
            Обработка на этом устройстве
          </div>
        </>
      )}
    </Modal>
  )
}
