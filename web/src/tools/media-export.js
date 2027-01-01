// Keep the WebCodecs and container-specific details outside the editors.
// The only inputs are a canvas redraw callback, optional PCM, and a clock.
import * as MP4 from 'mp4-muxer'
import * as WebM from 'webm-muxer'

export const fps = 24
const micros = (seconds) => Math.round(seconds * 1e6)

function encodeSamples(encoder, audio, offset, size) {
  const { sampleRate, numberOfChannels } = audio
  const data = new Float32Array(numberOfChannels * size)
  for (let channel = 0; channel < numberOfChannels; channel++) {
    data.set(audio.getChannelData(channel).subarray(offset, offset + size), size * channel)
  }
  const chunk = new AudioData({
    format: 'f32-planar',
    sampleRate,
    numberOfChannels,
    numberOfFrames: size,
    data,
    timestamp: micros(offset / sampleRate),
  })
  try {
    encoder.encode(chunk)
  } finally {
    chunk.close()
  }
}

// webm-muxer ends the clip where its last frame starts. When no sound reaches
// the end, a three-second clip then reads as 2.96 s.
function setLength(buffer, seconds) {
  const head = new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength))
  const at = head.findIndex((byte, i) => byte === 0x44 && head[i + 1] === 0x89 && head[i + 2] === 0x88)
  if (at > 0) new DataView(buffer).setFloat64(at + 3, seconds * 1000)
}

export async function encodeFrames({ canvas, total, format, signal, progress, draw, audio }) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined')
    throw Error('Video encoding needs WebCodecs. Try a current version of Chrome.')
  signal.throwIfAborted()
  const fallback = () => encodeFrames({ canvas, total, format: 'webm', signal, progress, draw, audio })
  const webm = format === 'webm'
  const { width, height } = canvas
  const { Muxer, ArrayBufferTarget } = webm ? WebM : MP4
  const videoConfig = {
    codec: webm ? 'vp09.00.10.08' : width * height > 2073600 ? 'avc1.420033' : 'avc1.42002a',
    width,
    height,
    framerate: fps,
    bitrate: Math.max(1000000, width * height * 4),
    ...(!webm && { avc: { format: 'avc' } }),
  }
  if (!(await VideoEncoder.isConfigSupported(videoConfig)).supported) {
    if (format === 'auto') return fallback()
    throw Error('This browser cannot encode this format. Try a different output format or Chrome.')
  }
  const track = audio && { sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels }
  const audioConfig = { ...track, codec: webm ? 'opus' : 'mp4a.40.2', bitrate: 128000 }
  if (
    audio &&
    (typeof AudioEncoder === 'undefined' ||
      typeof AudioData === 'undefined' ||
      !(await AudioEncoder.isConfigSupported(audioConfig)).supported)
  ) {
    if (format === 'auto') return fallback()
    throw Error(
      (webm ? 'Opus' : 'AAC') +
        ' audio encoding is unavailable. Choose ' +
        (webm ? 'MP4' : 'WebM') +
        ' or remove the recording.',
    )
  }
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: { codec: webm ? 'V_VP9' : 'avc', width, height, frameRate: fps },
    ...(audio && { audio: { ...track, codec: webm ? 'A_OPUS' : 'aac' } }),
    ...(!webm && { fastStart: 'in-memory' }),
    firstTimestampBehavior: 'offset',
  })
  let failure
  const error = (reason) => {
    failure ??= reason
  }
  function check() {
    signal.throwIfAborted()
    if (failure) throw failure
  }
  const output = (add) => (chunk, metadata) => {
    try {
      if (!signal.aborted && !failure) add.call(muxer, chunk, metadata)
    } catch (e) {
      error(e)
    }
  }
  let video, sound
  const close = () => {
    for (const encoder of [video, sound]) if (encoder && encoder.state !== 'closed') encoder.close()
  }
  signal.addEventListener('abort', close, { once: true })
  try {
    check()
    video = new VideoEncoder({ output: output(muxer.addVideoChunk), error })
    video.configure(videoConfig)
    if (audio) {
      sound = new AudioEncoder({ output: output(muxer.addAudioChunk), error })
      sound.configure(audioConfig)
    }
    const count = Math.ceil(total * fps)
    let offset = 0
    for (let f = 0; f < count; f++) {
      check()
      const time = f / fps
      const end = Math.min(total, (f + 1) / fps)
      await draw(time)
      check()
      const frame = new VideoFrame(canvas, {
        timestamp: micros(time),
        duration: micros(end) - micros(time),
      })
      try {
        video.encode(frame, { keyFrame: f % (2 * fps) === 0 })
      } finally {
        frame.close()
      }
      if (sound) {
        const until = Math.min(audio.length, Math.round(end * audio.sampleRate))
        while (offset < until) {
          const size = Math.min(Math.round(audio.sampleRate * 0.02), until - offset)
          encodeSamples(sound, audio, offset, size)
          offset += size
        }
      }
      // Yield to cancellation and avoid queuing an entire movie in GPU memory.
      if (f % 6 === 0) {
        progress(Math.floor(((f + 1) * 100) / count))
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      while (video.encodeQueueSize > 5 || sound?.encodeQueueSize > 24) {
        check()
        await new Promise((resolve) => setTimeout(resolve, 4))
      }
    }
    await Promise.all([video.flush(), sound?.flush()])
    check()
    muxer.finalize()
    if (webm) setLength(target.buffer, total)
    return new Blob([target.buffer], { type: webm ? 'video/webm' : 'video/mp4' })
  } catch (e) {
    check()
    throw e
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
}
