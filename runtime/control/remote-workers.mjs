// Health-aware selection for remote workers. This module deliberately only
// chooses a worker; callers own submission and must not retry an ambiguous run.
const maxCooldown = 2 * 60 * 1000

export function remoteWorkerRouter({ now = Date.now, cooldown = 15 * 1000 } = {}) {
  const workers = new Map()

  function record(name) {
    if (!workers.has(name)) workers.set(name, {
      healthy: false, busy: false, models: [], failures: 0, retryAt: 0, used: 0,
    })
    return workers.get(name)
  }

  function observe(name, { busy, models }) {
    const state = record(name)
    state.healthy = true
    state.busy = busy
    state.models = models
    state.failures = 0
    state.retryAt = 0
    return state
  }

  function fail(name) {
    const state = record(name)
    state.healthy = false
    state.failures++
    state.retryAt = now() + Math.min(cooldown * 2 ** (state.failures - 1), maxCooldown)
    return state
  }

  function choose(names, { engine, model, ready = () => true } = {}) {
    const candidates = names.map(name => ({ name, state: workers.get(name) }))
      .filter(({ name, state }) => state?.healthy && !state.busy && state.retryAt <= now() && ready(name))
      .filter(({ state }) => engine !== 'comfyui' || !model || state.models.includes(model))
      .sort((a, b) => a.state.used - b.state.used)
    const selected = candidates[0]
    if (!selected) return undefined
    selected.state.used = now()
    return selected.name
  }

  function snapshot(name) {
    const state = workers.get(name)
    return state && { ...state }
  }

  return { observe, fail, choose, snapshot }
}
