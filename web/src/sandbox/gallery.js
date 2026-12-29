import { strToU8, zipSync } from 'fflate'
import { download } from '../console/store.js'

const ext = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
}
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export async function readResult(url, limit = 32 * 1024 * 1024) {
  if (!/^data:(image|video)\/|^https:\/\//.test(url)) throw Error('Choose an image or video result.')
  const res = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(45000),
  })
  if (!res.ok || !res.body) throw Error('Result unavailable. Check the original job in Queue.')
  const type = res.headers.get('content-type')?.split(';')[0]
  if (!Object.hasOwn(ext, type)) throw Error('Use PNG, JPEG, WebP, MP4 or WebM.')
  const reader = res.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw Error('File too large. Open the original in Queue.')
    }
    chunks.push(value)
  }
  if (!size) throw Error('The file is empty. Retry the render.')
  return new Blob(chunks, { type })
}
export async function saveResult(tile) {
  const blob = await readResult(tile.url, 64 * 1024 * 1024)
  const suffix = tile.seed ?? tile.label.replace(/[^a-z0-9]+/gi, '-')
  download(blob, 'result-' + suffix + '.' + ext[blob.type])
}

export async function packageGallery(round) {
  const files = {},
    references = [],
    tiles = [],
    manifest = []
  let remaining = 96 * 1024 * 1024
  for (const [i, url] of (round.images || []).entries()) {
    const blob = await readResult(url, remaining)
    remaining -= blob.size
    const name = 'input-' + (i + 1) + '.' + ext[blob.type]
    files[name] = new Uint8Array(await blob.arrayBuffer())
    references.push(name)
  }
  for (const [i, tile] of round.results.entries()) {
    if (!tile.url) continue
    const blob = await readResult(tile.url, remaining)
    remaining -= blob.size
    const name = 'output-' + (i + 1) + '.' + ext[blob.type]
    files[name] = new Uint8Array(await blob.arrayBuffer())
    const caption = escape(tile.label) + (tile.seed == null ? '' : ' · Seed ' + escape(tile.seed))
    const media = blob.type.startsWith('video/')
      ? '<video controls src="' + name + '"></video>'
      : '<img src="' + name + '" alt="">'
    tiles.push('<figure>' + media + '<figcaption>' + caption + '</figcaption></figure>')
    manifest.push({ name, model: tile.endpoint, label: tile.label, seed: tile.seed, elapsed: tile.elapsed, estimate: tile.price })
  }
  if (!tiles.length) throw Error('Wait for a result to finish before exporting.')
  files['index.html'] =
    strToU8(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; media-src 'self' file:; style-src 'unsafe-inline'">
 <title>OpenFal comparison</title><style>body{font:16px/1.5 system-ui;margin:4vw;color:#191919}h1{font-size:24px}p{white-space:pre-wrap;overflow-wrap:anywhere}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:16px}figure{margin:0}figcaption{overflow-wrap:anywhere}img,video{width:100%;border-radius:8px}</style>
 <h1>OpenFal comparison</h1><p>${escape(round.prompt)}</p><main>${tiles.join('')}</main>`)
  files['settings.json'] = strToU8(
    JSON.stringify(
      {
        prompt: round.prompt,
        references,
        seed: round.seed,
        repeat: round.repeat || 1,
        ratio: round.ratio,
        mode: round.mode,
        models: round.ids,
        settings: round.settings,
        results: manifest,
      },
      null,
      2,
    ),
  )
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
}
