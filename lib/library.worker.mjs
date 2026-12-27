import { readTelemetry } from './telemetry.mjs'

// Scan one file at a time. No video decoder, decoded frames, coordinates or large
// motion arrays are kept in the clip library.
self.onmessage = async ({ data: { file, index } }) => {
  try {
    const { points, duration, hasGyro, width, height, camera } = await readTelemetry(file)
    postMessage({
      index,
      duration,
      width,
      height,
      camera,
      hasGyro,
      coverage: points.at(-1)?.coverage || 0,
      first: points[0]?.t ?? null,
    })
  } catch {
    postMessage({ index, unknown: true })
  }
}
