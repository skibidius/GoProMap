import {
  Input,
  BlobSource,
  ALL_FORMATS,
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  BufferTarget,
  StreamTarget,
  Conversion,
  CanvasSource,
  Quality,
  canEncodeVideo,
} from 'mediabunny'
import { creditText } from './credits.mjs'
import { createScene } from './overlay.mjs'

let conversion,
  canceled = false,
  out
const check = () => {
  if (canceled) throw new DOMException('Отменено', 'AbortError')
}

async function destination(fileHandle, estimate) {
  // The muxer's close() may also run on cancellation. Only commit the browser's
  // safe-write stream ourselves after a successful conversion.
  if (fileHandle) {
    const file = await fileHandle.createWritable()
    const stream = new WritableStream({ write: (chunk) => file.write(chunk) })
    return {
      target: new StreamTarget(stream, { chunked: true, chunkSize: 4 * 1024 * 1024 }),
      finish: async () => {
        await file.close()
        return {}
      },
      abort: () => file.abort(),
    }
  }
  if (estimate > 160 * 1024 * 1024) {
    if (!navigator.storage?.getDirectory)
      throw Error('Для длинного экспорта откройте редактор в Chrome или Edge на компьютере.')
    const root = await navigator.storage.getDirectory()
    const name = 'gopromap-' + crypto.randomUUID() + '.tmp'
    const handle = await root.getFileHandle(name, { create: true })
    const file = await handle.createSyncAccessHandle()
    const stream = new WritableStream({
      write: (chunk) => {
        const bytes = file.write(chunk.data, { at: chunk.position })
        if (bytes !== chunk.data.length) throw Error('Недостаточно места для экспорта')
      },
    })
    return {
      target: new StreamTarget(stream, { chunked: true }),
      finish: async () => {
        file.flush()
        file.close()
        return { blob: await handle.getFile(), temp: name }
      },
      abort: async () => {
        file.close()
        await root.removeEntry(name)
      },
    }
  }
  const target = new BufferTarget()
  return { target, finish: async (type) => ({ blob: new Blob([target.buffer], { type }) }), abort: () => {} }
}

async function encode({ file, fileHandle, meta, s, tiles, opts }) {
  const { start, end, width, height, fps, codec, bitrate, audio, mode } = opts
  const overlay = mode === 'alpha',
    webm = overlay || codec === 'vp9'
  if (!self.VideoEncoder || !self.OffscreenCanvas)
    throw Error('Браузер не поддерживает WebCodecs. Откройте страницу в новом Chrome или Edge по HTTPS.')
  const quality = new Quality({ bitrate })
  if (!(await canEncodeVideo(codec, { width, height, quality, frameRate: fps }))) {
    throw Error('Кодек не поддерживает эти параметры. Выберите 1080p и H.264 или VP9.')
  }
  check()
  const paint = createScene(meta, tiles)
  const description = creditText(s, meta, tiles, overlay)
  const tags = description ? { description } : {}
  const canvas = new OffscreenCanvas(width, height)
  const c = canvas.getContext('2d', { alpha: overlay })
  const dest = await destination(fileHandle, ((end - start) * (bitrate + 256000)) / 8)
  let input
  try {
    let last = 0,
      bytes = 0,
      frames = 0
    const begin = performance.now()
    const report = (progress) => {
      const now = performance.now()
      if (now - last < 150 && progress < 1) return
      last = now
      postMessage({ type: 'progress', progress, bytes, frames, elapsed: (now - begin) / 1000 })
    }
    dest.target.on('write', ({ end }) => {
      bytes = Math.max(bytes, end)
    })
    out = new Output({
      format: webm
        ? new WebMOutputFormat()
        : new Mp4OutputFormat({ fastStart: false, metadataFormat: 'mdta' }),
      target: dest.target,
    })
    if (overlay) {
      const source = new CanvasSource(canvas, { codec, quality, alpha: 'keep', keyFrameInterval: 2 })
      out.addVideoTrack(source, { frameRate: fps })
      out.setMetadataTags(tags)
      await out.start()
      const count = Math.ceil((end - start) * fps)
      for (let i = 0; i < count; i++) {
        check()
        c.clearRect(0, 0, width, height)
        paint(c, width, height, start + i / fps, s, null, true)
        await source.add(i / fps, Math.min(1 / fps, end - start - i / fps))
        frames++
        report((i + 1) / count)
      }
      source.close()
      await out.finalize()
    } else {
      input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
      const video = await input.getPrimaryVideoTrack()
      if (!video || !(await video.canDecode()))
        throw Error(
          'Браузер не декодирует исходное видео. Попробуйте Chrome с аппаратным ускорением или экспортируйте прозрачный слой.',
        )
      const hasAudio = audio && !!(await input.getPrimaryAudioTrack())
      check()
      conversion = await Conversion.init({
        input,
        output: out,
        tracks: 'primary',
        trim: { start, end },
        tags,
        video: {
          codec,
          quality,
          width,
          height,
          fit: 'fill',
          frameRate: fps,
          forceTranscode: true,
          allowTransformationMetadata: false,
          keyFrameInterval: 2,
          processedWidth: width,
          processedHeight: height,
          process(sample) {
            check()
            sample.draw(c, 0, 0, width, height)
            paint(c, width, height, start + sample.timestamp, s, canvas)
            frames++
            return canvas
          },
        },
        audio: hasAudio ? { codec: webm ? 'opus' : 'aac' } : { discard: true },
        showWarnings: false,
      })
      if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.isVideoTrack())) {
        throw Error(
          'Не удалось подготовить видеокодек. Попробуйте снизить разрешение или выбрать другой формат.',
        )
      }
      if (hasAudio && !conversion.utilizedTracks.some((t) => t.isAudioTrack()))
        throw Error('В этом браузере нет кодека для звука. Выберите WebM или отключите звук в экспорте.')
      check()
      conversion.onProgress = report
      await conversion.execute()
    }
    check()
    if (!frames) throw Error('В выделенном фрагменте нет кадров')
    const result = await dest.finish(webm ? 'video/webm' : 'video/mp4')
    postMessage({ type: 'done', bytes, frames, ...result })
  } catch (error) {
    try {
      if (out?.state === 'started') await out.cancel()
    } catch {}
    try {
      await dest.abort()
    } catch {}
    throw error
  } finally {
    input?.dispose()
  }
}

self.onmessage = async ({ data }) => {
  if (data.cancel) {
    canceled = true
    try {
      await conversion?.cancel()
    } catch {}
    return
  }
  try {
    await encode(data)
  } catch (error) {
    postMessage({ type: canceled ? 'canceled' : 'error', message: error?.message || String(error) })
  }
}
