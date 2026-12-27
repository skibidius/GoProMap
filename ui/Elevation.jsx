import React, { useEffect, useState, useMemo } from 'react'
import { MountainSnow } from 'lucide-react'
import { elevationPlan, loadElevation } from '../lib/elevation.mjs'
import { Modal } from './common'

export function useElevation(points, demo, settings, notify, update) {
  const [allowed, allow] = useState(false)
  const [heights, setHeights] = useState(null)
  const [progress, setProgress] = useState(0)
  const active = settings.relief && !!points.length && (demo || allowed)
  const plan = useMemo(
    () => (!active ? null : demo ? 'demo' : elevationPlan(points, settings)),
    [active, demo, points, settings.follow, settings.span, settings.zoom, settings.keys],
  )
  const key = plan === 'demo' ? plan : plan?.key
  const dem = heights?.key === key ? heights : null
  useEffect(() => {
    if (!plan || dem) return
    const controller = new AbortController()
    setProgress(0)
    const timer = setTimeout(
      async () => {
        try {
          const result = await loadElevation(plan, controller.signal, (p) => {
            if (!controller.signal.aborted) setProgress(p)
          })
          if (!controller.signal.aborted) setHeights(result)
        } catch {
          if (controller.signal.aborted) return
          notify('Высоты недоступны. Можно повторить загрузку в разделе «3D» или продолжить без рельефа.')
          update({ relief: false })
        }
      },
      demo ? 0 : 340,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, dem])
  return {
    dem,
    allowed,
    allow,
    progress,
    busy: !!plan && !dem,
    reset: () => {
      allow(false)
      setHeights(null)
    },
  }
}
export function ReliefConsent({ close, accept }) {
  return (
    <Modal title="Загрузить рельеф" close={close}>
      <div className="reliefBanner">
        <MountainSnow size={28} />
        <b>Карта высот</b>
      </div>
      <p>
        Для этого маршрута редактор запросит у{' '}
        <a href="https://mapterhorn.com/" target="_blank" rel="noreferrer">
          Mapterhorn
        </a>{' '}
        участки карты высот. По ним сервис сможет определить примерный район съёмки. При смене масштаба могут
        потребоваться дополнительные участки.
      </p>
      <p>Видео и файл трека останутся на устройстве. Разрешение действует до смены видео или маршрута.</p>
      <div className="splitBtns">
        <button className="secondary" onClick={close}>
          Отмена
        </button>
        <button className="primary" onClick={accept}>
          <MountainSnow size={17} />
          Загрузить рельеф
        </button>
      </div>
    </Modal>
  )
}
