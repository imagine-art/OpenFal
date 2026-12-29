import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'

const limit = 120 * 1024 * 1024
const maxAssets = 500
const perFile = 32 * 1024 * 1024
const archiveError = 'Choose an Assets archive exported by OpenFal with an assets.json list.'
const imagePattern = /^data:image\/(png|jpeg|webp);base64,/
const mimeTypes = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', webp: 'image/webp' }

function imageBytes(data) {
  const match = imagePattern.exec(data || '')
  if (!match) throw Error('Only PNG, JPEG or WebP pictures can go in an Assets archive.')
  return {
    bytes: Uint8Array.from(atob(data.slice(match[0].length)), (c) => c.charCodeAt(0)),
    extension: match[1],
  }
}

function safeFile(name, extension, used) {
  const base =
    String(name || '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
      .trim()
      .replace(/\.(png|webp|jpe?g)$/i, '')
      .slice(0, 90) || 'image'
  let file = 'assets/' + base + '.' + extension
  let count = 2
  while (used.has(file.toLowerCase())) file = 'assets/' + base + '-' + count++ + '.' + extension
  used.add(file.toLowerCase())
  return file
}

export function packAssets(items) {
  if (!items.length) throw Error('Choose images first.')
  const files = Object.create(null)
  const used = new Set()
  const assets = []
  let size = 0
  for (const item of items) {
    const { bytes, extension } = imageBytes(item.data)
    size += bytes.length
    if (bytes.length > perFile) throw Error('Each picture must be 32 MiB or smaller.')
    if (size > limit) throw Error('Select fewer images for this export.')
    const file = safeFile(item.name, extension, used)
    const name = String(item.name || '').trim().slice(0, 140) || 'image'
    files[file] = bytes
    assets.push({
      file,
      name,
      folder: String(item.folder || 'Uploads'),
      tags: String(item.tags || '').trim().slice(0, 140),
    })
  }
  files['assets.json'] = strToU8(JSON.stringify({ version: 1, assets }, null, 2))
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
}

export function parseAssetsArchive(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (!bytes.length || bytes.length > limit) throw Error('Choose an Assets archive up to 120 MiB.')
  const seen = new Set()
  let total = 0
  let files
  try {
    files = unzipSync(bytes, {
      filter: ({ name, compression, size, originalSize }) => {
        if (
          compression !== 0 ||
          size !== originalSize ||
          seen.has(name) ||
          seen.size >= maxAssets + 1 ||
          !(name === 'assets.json' || /^assets\/[^/\\]+$/.test(name))
        )
          throw Error()
        seen.add(name)
        total += size
        if (total > limit || size > (name === 'assets.json' ? 512000 : perFile)) throw Error()
        return true
      },
    })
  } catch {
    throw Error(archiveError)
  }
  let meta
  try {
    meta = JSON.parse(strFromU8(files['assets.json']))
  } catch {
    throw Error(archiveError)
  }
  if (meta?.version !== 1 || !Array.isArray(meta.assets) || !meta.assets.length || meta.assets.length > maxAssets)
    throw Error(meta?.version === 1 && Array.isArray(meta.assets) && !meta.assets.length ? 'That archive has no pictures.' : archiveError)
  if (meta.assets.length !== Object.keys(files).length - 1) throw Error(archiveError)
  const used = new Set()
  return meta.assets.map((raw) => {
    const file = raw?.file
    if (typeof file !== 'string' || !/^assets\/[^/\\]+$/.test(file) || used.has(file) || !Object.hasOwn(files, file))
      throw Error(archiveError)
    used.add(file)
    const extension = file.split('.').pop().toLowerCase()
    const type = mimeTypes[extension]
    if (
      !type ||
      typeof raw.name !== 'string' ||
      !raw.name.trim() ||
      typeof raw.folder !== 'string' ||
      typeof raw.tags !== 'string'
    )
      throw Error(archiveError)
    return {
      file,
      name: raw.name.trim().slice(0, 140),
      folder: raw.folder,
      tags: raw.tags.trim().slice(0, 140),
      bytes: files[file],
      type,
    }
  })
}
