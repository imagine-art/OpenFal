import { encodeFrames } from './media-export.js'
import { readMovie } from './movie-reader.js'
import { wavFormat } from '../media/wave.js'

export async function narration(file, signal) {
  if (!file?.size) return
  if (file.size > 24 * 1024 * 1024) throw Error('Choose a WAV recording up to 24 MiB.')
  signal.throwIfAborted()
  const bytes = await file.arrayBuffer()
  if (!wavFormat(bytes))
    throw Error('Choose a WAV recording from Speech or the audio editor.')
  const context = new OfflineAudioContext(2, 1, 48000)
  const track = await context.decodeAudioData(bytes).catch(() => {
    throw Error('This WAV cannot be played. Try exporting it again.')
  })
  if (track.numberOfChannels > 2 || track.duration > 60)
    throw Error('Choose a mono or stereo recording up to one minute long.')
  signal.throwIfAborted()
  return track
}

// Replace the soundtrack and hold the last frame if speech is longer.
// Keep the original source blob and the workflow cache immutable.
export async function dub({ file, voice, format, signal, onFrame }) {
  if (!file?.size || file.size > 256 * 1024 * 1024) throw Error('Choose a source video up to 256 MiB.')
  const audio = await narration(voice, signal)
  if (!audio) throw Error('Add a WAV soundtrack or connect a speech step before exporting.')
  const reader = await readMovie(file, signal)
  try {
    const { video, duration } = reader
    if (duration > 60 || video.videoWidth * video.videoHeight > 4096 * 2160)
      throw Error('Use a video up to one minute long and at most 4K.')
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(video.videoWidth / 2) * 2
    canvas.height = Math.ceil(video.videoHeight / 2) * 2
    const ctx = canvas.getContext('2d', { alpha: false })
    return await encodeFrames({
      canvas,
      audio,
      format,
      signal,
      progress: onFrame,
      total: Math.max(duration, audio.duration),
      async draw(time) {
        const frame = await reader.seek(Math.min(time, Math.max(0, duration - 1 / 24)))
        ctx.drawImage(frame, 0, 0, canvas.width, canvas.height)
      },
    })
  } finally {
    reader.close()
  }
}
