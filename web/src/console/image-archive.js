import { zipSync, strToU8 } from 'fflate'
import { download } from './store.js'
import { packAssets } from './asset-archive.js'
export function pack(items, captions = false) {
  const files = {}
  if (!items.length) throw Error('Choose images first.')
  let size = 0
  for (const [i, item] of items.entries()) {
    size += item.data.length
    if (size > 120000000) throw Error('Select fewer images for this export.')
    const ext = item.data.split(';')[0].split('/')[1]
    const name = 'image-' + String(i + 1).padStart(4, '0')
    files[name + '.' + ext] = Uint8Array.from(atob(item.data.split(',')[1]), (c) => c.charCodeAt(0))
    if (captions) files[name + '.txt'] = strToU8(item.caption)
  }
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
}
export function archive(items, captions = false) {
  download(pack(items, captions), captions ? 'training.zip' : 'assets.zip')
}
export function archiveAssets(items) {
  download(packAssets(items), 'assets.zip')
}
