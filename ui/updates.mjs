import { useEffect, useState } from 'react'

export const build = import.meta.env.PROD
  ? document.querySelector('meta[name="gopromap-build"]')?.content
  : 'local'
const appUrl = (path) => new URL(import.meta.env.BASE_URL + path, document.baseURI)
let registration, installing
async function install(id) {
  if (!('serviceWorker' in navigator)) return
  const current = navigator.serviceWorker.controller
  if (current) {
    const channel = new MessageChannel()
    const active = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 500)
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer)
        resolve(data)
      }
      current.postMessage('current-build', [channel.port2])
    })
    channel.port1.close()
    if (active === id) {
      registration = await navigator.serviceWorker.getRegistration()
      return
    }
  }
  const url = appUrl('sw.js')
  url.searchParams.set('build', id)
  const reg = await navigator.serviceWorker.register(url, { scope: './', updateViaCache: 'none' })
  registration = reg
  const worker = reg.installing || reg.waiting || reg.active
  if (!worker || worker.state === 'activated') return
  await new Promise((resolve, reject) => {
    const state = () => {
      if (worker.state === 'redundant' || worker.state === 'activated') {
        worker.removeEventListener('statechange', state)
        if (worker.state === 'activated') resolve()
        else reject(Error('Installation interrupted'))
      }
    }
    worker.addEventListener('statechange', state)
    state()
  })
}

export function useUpdates() {
  const [available, setAvailable] = useState(false)
  const [status, setStatus] = useState('idle')
  async function check(manual = false) {
    if (!import.meta.env.PROD) {
      if (manual) setStatus('local')
      return
    }
    if (!navigator.onLine) {
      setStatus('offline')
      return
    }
    if (manual) setStatus('checking')
    try {
      const url = appUrl('release.json')
      url.searchParams.set('check', Date.now())
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(7000) })
      const { id } = await res.json()
      if (!res.ok || !/^[a-f0-9]{16}$/.test(id)) throw Error()

      if (id !== build || !registration) {
        if (!installing)
          installing = install(id).finally(() => {
            installing = null
          })
        await installing
      }
      setAvailable(id !== build)
      setStatus(id === build ? 'current' : 'ready')
    } catch {
      setStatus('offline')
    }
  }
  useEffect(() => {
    if (!import.meta.env.PROD) return
    let last = 0
    const refresh = () => {
      if (document.hidden || Date.now() - last < 30000) return
      last = Date.now()
      check()
    }
    const message = ({ data }) => {
      if (data?.type === 'release' && data.build !== build) {
        setAvailable(true)
        setStatus('ready')
      }
    }
    navigator.serviceWorker?.addEventListener('message', message)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', refresh)
    window.addEventListener('pageshow', refresh)
    const timer = setInterval(refresh, 5 * 60 * 1000)
    refresh()
    return () => {
      clearInterval(timer)
      navigator.serviceWorker?.removeEventListener('message', message)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])
  return {
    available,
    status,
    check: () => check(true),
    apply: () => {
      const url = new URL(location.href)
      url.searchParams.set('refresh', Date.now())
      location.replace(url)
    },
  }
}
