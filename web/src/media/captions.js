import { compile } from './vendor/webvtt.js'
import { linesFor } from '../tools/caption-lines.js'

// The Wizper schema accepts a segment limit of 10 to 29 seconds.
export function transcriptInput(audio_url, language, translate) {
  return {
    audio_url, language, task: translate ? 'translate' : 'transcribe',
    chunk_level: 'segment', max_segment_len: 10, merge_chunks: false,
  }
}

export function captions(chunks, duration) {
  if (!Array.isArray(chunks) || !chunks.length) throw Error('No timed speech found. Select a clip with speech.')
  const limit = Math.round(duration * 1000) / 1000
  let last = 0
  return chunks.map(({ timestamp, text }, index) => {
    const start = Math.round(timestamp?.[0] * 1000) / 1000
    const end = Math.min(limit, Math.round((timestamp?.[1] ?? chunks[index + 1]?.timestamp?.[0] ?? limit) * 1000) / 1000)
    if (!Number.isFinite(timestamp?.[0]) || !Number.isFinite(end) || start < last || end <= start || !text?.trim())
      throw Error('Check the text and time range of caption ' + (index + 1) + '. Keep captions in order inside the selection.')
    last = start
    return { start, end, text: text.trim().replace(/\s+/g, ' ') }
  })
}

// A provider may leave out a time or return a range that cannot be used. The text
// is already paid for, so keep every line and leave unknown times empty to fill in.
export function transcribed(chunks, duration) {
  const spoken = Array.isArray(chunks) ? chunks.filter((chunk) => chunk?.text?.trim()) : []
  if (!spoken.length) throw Error('No timed speech found. Select a clip with speech.')
  const limit = Math.round(duration * 1000) / 1000
  const seconds = (value) => Number.isFinite(value) ? Math.min(limit, Math.max(0, Math.round(value * 1000) / 1000)) : null
  let last = 0, unclear = 0
  const lines = spoken.map(({ timestamp, text }, i) => {
    const start = seconds(timestamp?.[0])
    const next = i + 1 < spoken.length ? spoken[i + 1].timestamp?.[0] : limit
    const end = seconds(timestamp?.[1] ?? next)
    if (start === null || end === null || start < last || end <= start) unclear++
    last = start ?? last
    return { text: text.trim().replace(/\s+/g, ' '), timestamp: [start, end] }
  })
  return { lines, unclear }
}

export function webvtt(cues) {
  return compile({
    valid: true,
    cues: cues.map(({ start, end, text }, i) => ({
      identifier: String(i + 1), start, end, styles: '',
      text: text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    })),
  })
}

// Use the same video decoder, audio resampler and encoder as the local film workflow.
// Time zero for both the audio and the captions is the beginning of the selected range.
export async function burnCaptions({ file, speech, cues, signal, progress }) {
  const [{ encodeFrames }, { readMovie }, { narration }] = await Promise.all([
    import('../tools/media-export.js'), import('../tools/movie-reader.js'), import('../tools/narration.js'),
  ])
  const audio = await narration(speech, signal)
  const reader = file ? await readMovie(file, signal) : null
  try {
    const video = reader?.video
    if (video && video.videoWidth * video.videoHeight > 4096 * 2160) throw Error('Use a movie up to 4K.')
    const canvas = document.createElement('canvas')
    const width = canvas.width = video ? Math.ceil(video.videoWidth / 2) * 2 : 1280
    const height = canvas.height = video ? Math.ceil(video.videoHeight / 2) * 2 : 720
    const ctx = canvas.getContext('2d', { alpha: false })
    return await encodeFrames({
      canvas, audio, signal, format: 'auto', progress, total: audio.duration,
      async draw(time) {
        ctx.fillStyle = '#151320'
        ctx.fillRect(0, 0, width, height)
        if (reader) {
          const frame = await reader.seek(Math.min(time, Math.max(0, reader.duration - 1 / 24)))
          ctx.drawImage(frame, 0, 0, width, height)
        }
        const words = cues.filter((cue) => time >= cue.start && time < cue.end).map((cue) => cue.text).join(' ')
        if (!words) return
        const size = Math.min(width / 17, height / 15)
        ctx.font = 'bold ' + size + 'px sans-serif'
        const lines = linesFor(words, ctx, width * 0.88)
        if (lines.length > 10) throw Error('Shorten long captions before burning them into a video.')
        const top = height * 0.92 - lines.length * size * 1.15
        ctx.fillStyle = '#000b'
        ctx.fillRect(0, top, width, height - top)
        ctx.fillStyle = 'white'
        ctx.textAlign = 'center'
        lines.forEach((line, i) => ctx.fillText(line, width / 2, top + size * (1 + i * 1.15), width * 0.92))
      },
    })
  } finally {
    reader?.close()
  }
}
