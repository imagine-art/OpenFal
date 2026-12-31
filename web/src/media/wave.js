// Walk RIFF/WAVE subchunks so metadata chunks before fmt (JUNK, bext, LIST, iXML)
// do not hide the recording's sample rate or format header.
export function wavFormat(input) {
  const view = ArrayBuffer.isView(input)
    ? new DataView(input.buffer, input.byteOffset, input.byteLength)
    : new DataView(input)
  if (view.byteLength < 12 || view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57415645) return null
  let offset = 12
  while (offset + 8 <= view.byteLength) {
    const id = view.getUint32(offset)
    const size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === 0x666d7420) {
      if (size < 16 || body + 16 > view.byteLength) return null
      return {
        format: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bitsPerSample: view.getUint16(body + 14, true),
      }
    }
    const next = body + size + (size % 2)
    if (next <= offset || next > view.byteLength) return null
    offset = next
  }
  return null
}

export function wavSampleRate(input, fallback = 48000) {
  const rate = wavFormat(input)?.sampleRate
  return rate >= 8000 && rate <= 96000 ? rate : fallback
}

// Interleave the selected frames without changing the number of channels.
export function wave(buffer, start, end, db, fade) {
  const { numberOfChannels: n, sampleRate: rate, length } = buffer
  const first = Math.round(rate * start),
    count = Math.min(length, Math.round(rate * end)) - first
  if (![1, 2].includes(n) || !(count > 0 && first >= 0 && db >= -36 && db <= 12))
    throw Error('Choose a valid range and a level from -36 to +12 dB.')
  const bytes = count * n * 2
  const data = new DataView(new ArrayBuffer(44 + bytes))
  const tag = (offset, text) => [...text].forEach((c, i) => data.setUint8(offset + i, c.charCodeAt(0)))
  const integer = (offset, value) => data.setUint32(offset, value, true)
  const word = (offset, value) => data.setUint16(offset, value, true)
  tag(0, 'RIFF')
  integer(4, 36 + bytes)
  tag(8, 'WAVEfmt ')
  integer(16, 16)
  word(20, 1)
  word(22, n)
  integer(24, rate)
  integer(28, rate * n * 2)
  word(32, n * 2)
  word(34, 16)
  tag(36, 'data')
  integer(40, bytes)
  const channels = Array.from({ length: n }, (_, i) => buffer.getChannelData(i))
  const gain = 10 ** (db / 20),
    edge = Math.min(count / 2, 0.025 * rate)
  for (let i = 0; i < count; i++) {
    const scale = gain * (fade ? Math.min(1, i / edge, (count - 1 - i) / edge) : 1)
    for (let c = 0; c < n; c++) {
      const x = Math.min(1, Math.max(-1, channels[c][first + i] * scale))
      data.setInt16(44 + (i * n + c) * 2, Math.round(x * (x < 0 ? 32768 : 32767)), true)
    }
  }
  return new Blob([data.buffer], { type: 'audio/wav' })
}
