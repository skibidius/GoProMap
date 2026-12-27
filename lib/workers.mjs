export const encoderWorker = () =>
  new Worker(new URL('./export.worker.mjs', import.meta.url), { type: 'module' })
export const filmWorker = () =>
  new Worker(new URL('./filmstrip.worker.mjs', import.meta.url), { type: 'module' })
export const telemetryWorker = () =>
  new Worker(new URL('./telemetry.worker.mjs', import.meta.url), { type: 'module' })
export const libraryWorker = () =>
  new Worker(new URL('./library.worker.mjs', import.meta.url), { type: 'module' })
