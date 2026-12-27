import { Input, BlobSource, ALL_FORMATS, EncodedPacketSink } from 'mediabunny'

// A few random-access keyframes, never 12 full seeks through a 5K GOP.
self.onmessage = async ({ data: { file, count } }) => {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  let decoder
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!video) return
    const duration = await video.computeDuration()
    const stats = await video.computePacketStats(90)
    postMessage({
      info: { fps: stats.averagePacketRate, hasAudio: !!(await input.getPrimaryAudioTrack()), duration },
    })
    if (!self.VideoDecoder || !(await video.canDecode())) return
    const config = await video.getDecoderConfig()
    if (!config) return
    const packets = new EncodedPacketSink(video)
    const canvas = new OffscreenCanvas(146, 82),
      c = canvas.getContext('2d', { alpha: false })
    let index = 0,
      prev = -Infinity
    decoder = new VideoDecoder({
      output: (frame) => {
        const r = frame.displayWidth / frame.displayHeight,
          w = Math.max(146, r * 82),
          h = w / r
        c.drawImage(frame, (146 - w) / 2, (82 - h) / 2, w, h)
        frame.close()
      },
      error: () => {},
    })
    decoder.configure(config)
    for (; index < count; index++) {
      const packet = await packets.getKeyPacket((duration * (index + 0.5)) / count)
      if (!packet) continue
      if (packet.timestamp !== prev) {
        decoder.decode(packet.toEncodedVideoChunk())
        await decoder.flush()
        prev = packet.timestamp
      }
      const bitmap = await createImageBitmap(canvas)
      postMessage({ bitmap, index }, [bitmap])
    }
  } catch {
    /* The HTML player remains usable when a secondary decoder is unavailable. */
  } finally {
    if (decoder?.state === 'configured') decoder.close()
    input.dispose()
    self.close()
  }
}
