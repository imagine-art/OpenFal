import { quoted } from '../models/charges.js'

export const elapsed = (start, end) =>
  Number.isFinite(start) && Number.isFinite(end) && end >= start ? end - start : null

export const isError = row => ['failed', 'interrupted', 'unavailable', 'expired'].includes(row.state)

export function completionSeconds(row) {
  const time = elapsed(row.at, row.ended)
  return !row.recovered && row.state === 'completed' && time !== null ? time / 1000 : null
}

// Queue times are observed intervals, never inferred from end-to-end latency.
export function waiting(row) {
  if (Number.isFinite(row.waitMs) && row.waitMs >= 0) return row.waitMs / 1000
  let start, total = 0, measured = false
  for (const { at, state } of row.events || []) {
    if (['queued', 'in_queue'].includes(state)) {
      if (Number.isFinite(at)) start ??= at
    } else {
      const wait = elapsed(start, at)
      if (wait !== null && ['running', 'in_progress'].includes(state)) {
        total += wait
        measured = true
      }
      start = undefined
    }
  }
  return measured ? total / 1000 : null
}

export const metrics = {
  requests: ['Requests', () => 1],
  duration: ['Mean completion time (s)', completionSeconds, 'mean'],
  waiting: ['Mean queue wait (s)', waiting, 'mean'],
  failed: ['Failed or unavailable requests', r => Number(isError(r))],
  estimate: ['Estimated spend (USD)', r => r.executionMs != null ? r.estimate : r.billable || r.recovered ? quoted(r) : null],
  charge: ['Confirmed charges (USD)', r => r.charge?.total],
}

export function series(rows, metric, group) {
  const [, read, average] = metrics[metric]
  const days = new Set(), groups = new Map()
  let measured = 0
  for (const row of rows) {
    const value = read(row)
    if (!Number.isFinite(value) || !Number.isFinite(row.at) || !Number.isFinite(new Date(row.at).getTime())) continue
    measured++
    const date = new Date(row.at).toISOString().slice(0, 10)
    days.add(date)
    const name = row[group]
    if (!groups.has(name)) groups.set(name, new Map())
    const points = groups.get(name)
    if (!points.has(date)) points.set(date, { count: 0, total: 0 })
    const point = points.get(date)
    point.count++
    point.total += value
  }
  const labels = [...days].sort()
  const datasets = Array.from(groups, ([label, points]) => ({
    label,
    data: labels.map(day => {
      const point = points.get(day)
      return point ? point.total / (average ? point.count : 1) : null
    }),
  }))
  return { labels, datasets, measured, stacked: !average }
}
