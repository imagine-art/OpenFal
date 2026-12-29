export function validRequest(endpoint, id) {
  return (
    /^[a-z0-9_-]+(?:\/[a-z0-9_-][a-z0-9_.-]*)+$/i.test(endpoint) &&
    endpoint.length <= 250 &&
    /^[a-z0-9_-]{1,128}$/i.test(id)
  )
}

const transition =
  /^(?:queued|running|accepted|unconfirmed|not submitted|in_queue|in_progress|completed|failed|cancelled|canceled|cancel requested|expired|unavailable|ready)$/i
export function addEvent(row, next, now = Date.now()) {
  if (typeof next !== 'string' || !transition.test(next)) return
  const state = next.toLowerCase()
  row.events ??= [{ at: row.at, state: transition.test(row.state) ? row.state.toLowerCase() : 'queued' }]
  if (row.events.at(-1)?.state !== state) row.events.push({ state, at: now })
  row.events = row.events.slice(-30)
  row.state = state
  if (['in_queue', 'queued', 'running', 'in_progress', 'cancel requested'].includes(state)) delete row.ended
  else row.ended ??= now
}

export function requestPage(rows, active, { term = '', state = '', page = 0, limit = 12 } = {}) {
  const find = term.trim().toLowerCase()
  const filtered = rows.filter(
    (r) =>
      !r.direct && ['fal', 'local'].includes(r.provider) &&
      r.endpoint !== 'fal-ai/flux-lora-fast-training' &&
      r.external &&
      validRequest(r.endpoint, r.external) &&
      !active.has(r.endpoint + ' ' + r.external) &&
      [r.endpoint, r.external, r.state].join(' ').toLowerCase().includes(find) &&
      (!state ||
        (state === 'pending'
          ? ['queued', 'running', 'in_queue', 'in_progress', 'cancel requested'].includes(r.state)
          : state === 'failed'
            ? ['failed', 'expired', 'unavailable', 'cancelled', 'canceled'].includes(r.state)
            : r.state === state)),
  )
  const count = filtered.length,
    pages = Math.max(1, Math.ceil(count / limit)),
    current = Math.max(0, Math.min(page, pages - 1))
  return { count, pages, current, items: filtered.slice(current * limit, (current + 1) * limit) }
}
export function queueError(error) {
  if (error?.message === 'Missing result')
    return { label: 'The provider reported completion without a result. Resume checks or review the request before running again.' }
  if (/HTTP 422/.test(error?.message || ''))
    return { state: 'failed', label: 'The model rejected the input. Review its settings before running again.' }
  if (/HTTP (401|403)/.test(error?.message || ''))
    return { label: 'Check your key and model permissions, then resume checks.' }
  if (/cancelled|canceled/i.test(error?.message || ''))
    return { state: 'cancelled', label: 'Request cancelled.' }
  if (/expire|\b(404|410)\b|not found/i.test(error?.message || ''))
    return {
      state: 'unavailable',
      label: 'This result may have expired. Check the request ID or look in Assets for a saved copy.',
    }
  return {
    label: 'Unable to check this request. Reconnect and retry the check. This will not run the model again.',
  }
}
