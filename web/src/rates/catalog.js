import { fetchCatalog, withRates } from '../../../runtime/imagineart-rates.mjs'
import snapshot from '../../../rates/rates.json'
export { quote, usd } from '../../../runtime/imagineart-rates.mjs'

export const savedRates = snapshot
const key = 'OpenFal:public-catalog:1'
const comparisons = snapshot.models.flatMap(m => m.providers.filter(p => p.provider !== 'ImagineArt'))
let pending, validUntil = 0

async function load() {
  let catalog
  try {
    catalog = await fetchCatalog()
    const live = withRates(catalog, comparisons)
    try { localStorage.setItem(key, JSON.stringify(catalog)) } catch { /* Private browsing or no space */ }
    return { ...live, live: true, sources: snapshot.sources, comparisonDate: snapshot.date }
  } catch {
    // Never combine part of a failed refresh with cached factors or FX.
    try {
      const cached = JSON.parse(localStorage.getItem(key))
      if (cached?.date >= snapshot.date && cached.models?.length) {
        return { ...withRates(cached, comparisons), live: false, sources: snapshot.sources, comparisonDate: snapshot.date }
      }
    } catch { /* The bundled snapshot remains available. */ }
    return { ...snapshot, live: false, comparisonDate: snapshot.date }
  }
}

export function loadRates({ refresh = false } = {}) {
  if (refresh || !pending || Date.now() > validUntil) {
    validUntil = Date.now() + 300000
    pending = load()
  }
  return pending
}
