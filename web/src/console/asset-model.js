const fold = (value) =>
  String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .trim()
const tagSet = (text) => new Set(text.split(',').map(fold).filter(Boolean))
export function folderName(raw, items) {
  const folder = raw.trim().normalize('NFKC')
  if (!folder || folder.length > 80 || /[\\/\u0000-\u001f]/.test(folder) || ['.', '..'].includes(folder))
    throw Error('Choose a folder name of 1 to 80 characters without slashes.')
  return items.find((a) => fold(a.folder) === fold(folder))?.folder || folder
}
export function assetName(item) {
  const suffix = item.data.split(';')[0].split('/')[1]
  const ext = suffix === 'jpeg' ? 'jpg' : suffix
  const clean = item.name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
    .trim()
    .replace(/\.(png|webp|jpe?g)$/i, '')
    .slice(0, 120)
  return (clean || 'image') + '.' + ext
}
export const parents = (a) => [...new Set([a.parent, ...(a.parents || [])].filter(Boolean))]
export const activeAssets = (items) => items.filter((a) => !a.deletedAt)
export const trashedAssets = (items) => items.filter((a) => a.deletedAt)
export function browse(
  items,
  { folder = '', text = '', tags = '', every = false, source = '', sort = 'newest' },
) {
  const requested = [...tagSet(tags)]
  const matches = items.filter((a) => {
    if (folder && a.folder !== folder) return false
    if (
      (source === 'generated' && !a.request) ||
      (source === 'edited' && !parents(a).length) ||
      (source === 'workflow' && !a.workflow) ||
      (source === 'uploads' && a.folder !== 'Uploads' && a.origin !== 'upload')
    )
      return false
    const haystack = [a.name, a.tags, a.folder, a.workflow, a.request].map(fold).join(' ')
    if (
      !fold(text)
        .split(/\s+/)
        .every((term) => haystack.includes(term))
    )
      return false
    const available = tagSet(a.tags || '')
    return !requested.length || requested[every ? 'every' : 'some']((t) => available.has(t))
  })
  return matches.sort((a, b) =>
    sort === 'oldest' ? a.at - b.at : sort === 'name' ? a.name.localeCompare(b.name) : b.at - a.at,
  )
}
export function byDay(rows, sort) {
  const days = new Map()
  const today = new Date().toDateString()
  for (const row of rows) {
    const date = new Date(row.at).toDateString()
    const label = sort === 'name' ? 'By name' : date === today ? 'Today' : date
    if (!days.has(label)) days.set(label, [])
    days.get(label).push(row)
  }
  return days
}
