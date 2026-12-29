import { artwork } from './art.js'
import curated from './collections.json' with { type: 'json' }
export const sections = curated.sections
export const labs = curated.labs
const aliases = {
  fal: 'fal-ai',
  ltx: 'ltx',
  'topaz-labs': 'topaz',
  'black-forest-labs': 'blackforestlabs',
  'bria-ai': 'bria',
  'luma-ai': 'luma',
}
export function byLab(id, slug) {
  const name = Object.hasOwn(aliases, slug) ? aliases[slug] : slug
  return (
    id.startsWith(name + '/') ||
    id.startsWith('fal-ai/' + name + '/') ||
    id.startsWith('fal-ai/' + name + '-') ||
    (slug === 'ltx' && id.startsWith('lightricks/ltx'))
  )
}
export function collectionRows(section, rows) {
  const all = new Map(rows.map((row) => [row.id, row]))
  const source = sections.find((s) => s.slug === section.source) || section
  const head = source.ids.map((id) => all.get(id) || archived(id))
  if (!['trending', 'recently-added'].includes(section.slug)) return head
  const rest = rows.filter((r) => !source.ids.includes(r.id))
  if (section.slug === 'recently-added') rest.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
  return [...head, ...rest]
}
function archived(id) {
  return {
    id,
    title: 'Outside the active catalog',
    category: 'Archived',
    tags: [],
    kind: 'archive',
    license: 'unspecified',
    image: artwork(id),
  }
}
export function archivedRows(rows) {
  const known = new Set(rows.map((r) => r.id))
  return [...new Set(sections.flatMap((s) => s.ids))].filter((id) => !known.has(id)).map(archived)
}
