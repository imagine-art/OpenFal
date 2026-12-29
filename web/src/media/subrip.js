import { captions } from './captions.js'

const time = '(\\d{2}):([0-5]\\d):([0-5]\\d)[,.](\\d{3})'
const range = new RegExp('^' + time + '\\s*-->\\s*' + time + '$')

function seconds([hours, minutes, seconds, ms]) {
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(ms) / 1000
}

export function readSubRip(input, duration) {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  if (!text) throw Error('Choose an SRT file with at least one caption.')
  const blocks = text.split(/\n(?:[ \t]*\n)+/)
  if (blocks.length > 1000) throw Error('Use an SRT file with up to 1,000 captions.')
  const lines = blocks.map((block, i) => {
    const rows = block.split('\n')
    if (/^\d+$/.test(rows[0].trim())) rows.shift()
    const match = range.exec(rows.shift()?.trim() ?? '')
    if (!match) throw Error('Check the time range of SRT cue ' + (i + 1) + '.')
    const start = seconds(match.slice(1, 5))
    const end = seconds(match.slice(5))
    if (end > Math.round(duration * 1000) / 1000)
      throw Error('SRT cue ' + (i + 1) + ' ends outside the audio selection.')
    return { timestamp: [start, end], text: rows.join(' ') }
  })
  // Validate the whole file before replacing any of the editor's lines.
  return captions(lines, duration).map(({ start, end, text }) => ({ timestamp: [start, end], text }))
}

function stamp(value) {
  const ms = Math.round(value * 1000)
  const parts = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
  return parts.map((part) => String(part).padStart(2, '0')).join(':') + ',' + String(ms % 1000).padStart(3, '0')
}

export function subRip(cues) {
  return cues.map(({ start, end, text }, i) =>
    [i + 1, stamp(start) + ' --> ' + stamp(end), text].join('\r\n')
  ).join('\r\n\r\n') + '\r\n'
}
