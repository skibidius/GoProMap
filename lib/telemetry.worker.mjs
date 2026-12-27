import { readTelemetry, sensorFile } from './telemetry.mjs'
self.onmessage = async (e) => {
  try {
    if (e.data.sensor) {
      const blob = await sensorFile(e.data.file, e.data.sensor)
      postMessage({ blob })
      return
    }
    const result = await readTelemetry(e.data, (progress) => postMessage({ progress }))
    postMessage({ result })
  } catch (error) {
    postMessage({ error: error.message })
  }
}
