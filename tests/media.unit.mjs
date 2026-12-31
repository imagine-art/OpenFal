import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { wave, wavFormat, wavSampleRate } from '../web/src/media/wave.js'
import { checkGlb } from '../web/src/media/geometry.js'
import { resultKind } from '../web/src/media/bridge.js'

test('PCM clipping, stereo interleaving, frame counts and gain validation', async () => {
  const input = {
    length: 4,
    sampleRate: 16000,
    numberOfChannels: 2,
    getChannelData: (i) => [0, 1, 0.25, 0].map((n) => (i ? -n : n)),
  }
  const blob = wave(input, 1 / 16000, 3 / 16000, 0, false)
  const bytes = new DataView(await blob.arrayBuffer())
  assert.equal(bytes.byteLength, 52)
  assert.equal(bytes.getUint32(24, true), 16000)
  assert.equal(bytes.getInt16(44, true), 32767)
  assert.equal(bytes.getInt16(46, true), -32768)
  assert.equal(bytes.getInt16(48, true), 8192)
  assert.throws(() => wave(input, 0, 1, 24, false), /level/)
})
test('GLB importer rejects invalid headers and linked resources before loading textures', () => {
  assert.throws(() => checkGlb(new ArrayBuffer(50)), /binary/)
  const body = Buffer.from(JSON.stringify({ images: [{ uri: 'https://example.com/img.png' }] }))
  const file = new ArrayBuffer(body.byteLength + 20),
    view = new DataView(file)
  ;[0x46546c67, 2, file.byteLength, body.byteLength, 0x4e4f534a].forEach((v, i) =>
    view.setUint32(4 * i, v, true),
  )
  new Uint8Array(file, 20).set(body)
  assert.throws(() => checkGlb(file), /self-contained/)
})
test('hosted previews use typed media or file paths and ignore query strings', () => {
  assert.equal(resultKind('https://example.org/asset?ext=.png', 'audio/wav'), 'audio')
  assert.equal(resultKind('https://example.org/model.GLB?token=1'), 'mesh')
  assert.equal(resultKind('https://example.org/media', 'model/gltf-binary'), 'mesh')
  assert.equal(resultKind('https://example.org/open?url=.mp4'), '')
  assert.equal(resultKind('javascript:foo.wav'), '')
})

test('media edits restore the original, branch after undo, and drop history on a fresh source', async () => {
  const { editHistory } = await import('../web/src/media/history.js')
  const undo = {}, redo = {}
  const host = { querySelector: (q) => q === '[data-undo]' ? undo : redo, addEventListener() {} }
  let state = { start: 0, end: 2 }
  const history = editHistory(host, () => state, (next) => { state = next })
  assert.equal(undo.disabled, true)
  state = { start: 0.25, end: 2 }
  history.capture()
  undo.onclick()
  assert.deepEqual(state, { start: 0, end: 2 })
  redo.onclick()
  assert.equal(state.start, 0.25)
  undo.onclick()
  state = { start: 0, end: 1 }
  history.capture()
  assert.equal(redo.disabled, true)
  history.reset()
  assert(undo.disabled && redo.disabled)
})

test('timed Whisper chunks export a valid UTF-8 subtitle track and respect the WAV range', async () => {
  const { captions, webvtt } = await import('../web/src/media/captions.js')
  const words = captions([
    { timestamp: [0.251, 1.5], text: 'Tea & <milk>' },
    { timestamp: [1.502, null], text: 'شكراً' },
  ], 2.25)
  assert.equal(webvtt(words), 'WEBVTT\n\n1\n00:00:00.251 --> 00:00:01.500\nTea &amp; &lt;milk&gt;\n\n2\n00:00:01.502 --> 00:00:02.250\nشكراً\n')
  assert.throws(() => captions([{ timestamp: [0, 0], text: 'invalid' }], 5), /range/)
  assert.throws(() => captions([{ timestamp: [1, 2], text: 'after' }, { timestamp: [0, 1], text: 'before' }], 2), /order/)
})

test('paid jobs require a configured provider and approval before submitting once through the queue', async () => {
  const { mediaRequest } = await import('../web/src/media/provider.js')
  const calls = []
  const runner = {
    open: (manual) => calls.push(manual),
    async inference(body) {
      calls.push(body)
      return { submit: { request_id: 'one' }, status: { status: 'COMPLETED' }, result: { data: { audio: { url: 'https://example.org/one' } } } }[body.action]
    },
  }
  const params = { endpoint: 'fal-ai/ace-step', input: { tags: 'soft jazz', duration: 10 }, status() {}, approve: () => false, signal: new AbortController().signal }
  await mediaRequest(runner, params)
  assert.deepEqual(calls, [true])
  runner.status = { providers: ['fal'] }
  await mediaRequest(runner, params)
  assert.deepEqual(calls, [true])
  const result = await mediaRequest(runner, { ...params, approve: () => true })
  assert.equal(result.audio.url, 'https://example.org/one')
  assert.deepEqual(calls.slice(1).map((r) => r.action), ['submit', 'status', 'result'])
  assert.deepEqual(calls[1].input, params.input)
})

test('a stop while a 3D submission is in flight cancels exactly the accepted job', async () => {
  const { mediaRequest } = await import('../web/src/media/provider.js')
  const abort = new AbortController()
  const calls = []
  const runner = {
    status: { providers: ['fal'] },
    async inference(body) {
      calls.push(body)
      if (body.action === 'submit') abort.abort()
      return { request_id: 'accepted' }
    },
  }
  const params = { endpoint: 'fal-ai/trellis', input: { image_url: 'https://example.org/picture' }, status() {}, approve: () => true, signal: abort.signal }
  await assert.rejects(mediaRequest(runner, params), { name: 'AbortError' })
  assert.deepEqual(calls.map((r) => r.action), ['submit', 'cancel'])
  assert.equal(calls[1].requestId, 'accepted')
})

test('Trellis settings and texture identity follow the typed endpoint and Three.js maps', async () => {
  const { objectRequest, textures } = await import('../web/src/media/object.js')
  const image = 'https://example.org/input.png'
  assert.deepEqual(objectRequest(image, 1024, '0'), { image_url: image, texture_size: 1024, seed: 0 })
  assert.deepEqual(objectRequest(image, 2048, ''), { image_url: image, texture_size: 2048 })
  assert.throws(() => objectRequest(image, 4096, ''), /size/)
  assert.throws(() => objectRequest(image, 512, '1.2'), /seed/)
  const { Mesh, MeshStandardMaterial, Texture, Group } = await import('three')
  const group = new Group()
  const color = new Texture({ width: 8, height: 8 })
  const normal = new Texture({ width: 32, height: 32 })
  group.add(new Mesh(undefined, new MeshStandardMaterial({ map: color, normalMap: normal })))
  group.add(new Mesh(undefined, new MeshStandardMaterial({ map: color })))
  const images = textures(group)
  assert.deepEqual(images.map((r) => r.label), ['Color', 'Normals'])
  assert.equal(images[0].image, color.image)
})

test('Wizper sends the selected language and the shortest supported segment for each task', async () => {
  const { transcriptInput } = await import('../web/src/media/captions.js')
  const audio = 'https://example.org/source.wav'
  for (const [translate, task] of [[false, 'transcribe'], [true, 'translate']]) {
    assert.deepEqual(transcriptInput(audio, 'ur', translate), {
      audio_url: audio, language: 'ur', task, chunk_level: 'segment', max_segment_len: 10, merge_chunks: false,
    })
  }
})

test('a paid transcript keeps every spoken line when the provider leaves out or mixes up times', async () => {
  const { captions, transcribed } = await import('../web/src/media/captions.js')
  const clean = [{ timestamp: [0, 1.2], text: ' One ' }, { timestamp: [1.2, null], text: 'two' }, { timestamp: [2, null], text: 'three' }]
  const good = transcribed(clean, 3)
  assert.equal(good.unclear, 0)
  assert.deepEqual(good.lines, captions(clean, 3).map(({ start, end, text }) => ({ text, timestamp: [start, end] })))

  const { lines, unclear } = transcribed([
    { timestamp: [null, 1], text: 'no start' },
    { timestamp: [1, 1], text: 'no length' },
    { timestamp: [1, 1.5], text: ' ' },
    { timestamp: [0.5, null], text: 'out of order' },
    { timestamp: [null, null], text: 'no times' },
    { timestamp: [2, 9], text: 'past the end' },
  ], 3)
  assert.deepEqual(lines, [
    { text: 'no start', timestamp: [null, 1] },
    { text: 'no length', timestamp: [1, 1] },
    { text: 'out of order', timestamp: [0.5, null] },
    { text: 'no times', timestamp: [null, 2] },
    { text: 'past the end', timestamp: [2, 3] },
  ])
  assert.equal(unclear, 4)
  // Exports still refuse them until the times are corrected.
  assert.throws(() => captions(lines, 3), /caption 1/)
  for (const empty of [undefined, [], [{ timestamp: [0, 1], text: '' }]])
    assert.throws(() => transcribed(empty, 3), /No timed speech/)
})

function riffChunk(tag, payload) {
  const pad = payload.byteLength % 2
  const out = new Uint8Array(8 + payload.byteLength + pad)
  for (let i = 0; i < 4; i++) out[i] = tag.charCodeAt(i)
  new DataView(out.buffer).setUint32(4, payload.byteLength, true)
  out.set(payload, 8)
  return out
}

function wavWithChunks(chunks, form = 'WAVE') {
  const bodySize = 4 + chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const out = new Uint8Array(8 + bodySize)
  const view = new DataView(out.buffer)
  for (let i = 0; i < 4; i++) {
    out[i] = 'RIFF'.charCodeAt(i)
    out[8 + i] = form.charCodeAt(i)
  }
  view.setUint32(4, bodySize, true)
  let offset = 12
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

function fmtPayload({ format = 1, channels = 1, sampleRate = 24000, bitsPerSample = 16 } = {}) {
  const payload = new Uint8Array(16)
  const view = new DataView(payload.buffer)
  const blockAlign = channels * (bitsPerSample / 8)
  view.setUint16(0, format, true)
  view.setUint16(2, channels, true)
  view.setUint32(4, sampleRate, true)
  view.setUint32(8, sampleRate * blockAlign, true)
  view.setUint16(12, blockAlign, true)
  view.setUint16(14, bitsPerSample, true)
  return payload
}

test('WAV header reader preserves sample rate across leading metadata chunks and rejects non-WAVE RIFF files', async (t) => {
  const standard = await wave({
    length: 4,
    sampleRate: 22050,
    numberOfChannels: 1,
    getChannelData: () => new Float32Array([0, 0.5, -0.5, 0]),
  }, 0, 4 / 22050, 0, false).arrayBuffer()
  assert.deepEqual(wavFormat(standard), { format: 1, channels: 1, sampleRate: 22050, bitsPerSample: 16 })
  assert.equal(wavSampleRate(standard), 22050)

  const sample = await readFile('docs/real-runs/speech.wav')
  assert.equal(wavSampleRate(sample), 24000)

  const tagged = wavWithChunks([
    riffChunk('JUNK', new Uint8Array(28)),
    riffChunk('LIST', new Uint8Array(19)), // odd size requires a 1-byte RIFF pad
    riffChunk('bext', new Uint8Array(602)), // pushes fmt well past byte 44
    riffChunk('fmt ', fmtPayload({ channels: 2, sampleRate: 44100, bitsPerSample: 24 })),
    riffChunk('data', new Uint8Array(12)),
  ])
  assert.deepEqual(wavFormat(tagged), { format: 1, channels: 2, sampleRate: 44100, bitsPerSample: 24 })
  assert.equal(wavSampleRate(tagged), 44100)

  // Non-WAVE RIFF containers (such as WebP or AVI) must not be treated as WAV.
  const webp = wavWithChunks([riffChunk('VP8 ', new Uint8Array(24))], 'WEBP')
  assert.equal(wavFormat(webp), null)
  assert.equal(wavSampleRate(webp), 48000)

  // Out-of-range sample rates and truncated or overflowing chunks fall back safely.
  const extremeRate = wavWithChunks([riffChunk('fmt ', fmtPayload({ sampleRate: 192000 }))])
  assert.equal(wavFormat(extremeRate)?.sampleRate, 192000)
  assert.equal(wavSampleRate(extremeRate), 48000)

  const truncatedFmt = wavWithChunks([riffChunk('fmt ', new Uint8Array(8))])
  assert.equal(wavFormat(truncatedFmt), null)

  const overflow = wavWithChunks([riffChunk('JUNK', new Uint8Array(8))])
  new DataView(overflow.buffer).setUint32(16, 0xffffffff, true)
  assert.equal(wavFormat(overflow), null)
  assert.equal(wavSampleRate(new Uint8Array(4)), 48000)

  // narration() validates the RIFF/WAVE header before invoking OfflineAudioContext.
  const { narration } = await import('../web/src/tools/narration.js')
  const originalAudioContext = globalThis.OfflineAudioContext
  let decoded = 0
  globalThis.OfflineAudioContext = class {
    async decodeAudioData() {
      decoded++
      return { numberOfChannels: 1, duration: 1 }
    }
  }
  t.after(() => { globalThis.OfflineAudioContext = originalAudioContext })

  await assert.rejects(
    narration(new Blob([webp], { type: 'audio/wav' }), new AbortController().signal),
    /Choose a WAV/,
  )
  assert.equal(decoded, 0)

  const track = await narration(new Blob([tagged], { type: 'audio/wav' }), new AbortController().signal)
  assert.equal(decoded, 1)
  assert.equal(track.duration, 1)
})
