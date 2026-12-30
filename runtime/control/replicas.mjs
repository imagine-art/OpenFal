// PQueue owns each physical slot. The SQLite job queue stays authoritative
// until the chosen worker has a slot, so waiting jobs can still be cancelled.
import PQueue from 'p-queue'
import { z } from 'zod'
import { remoteWorkerRouter } from './remote-workers.mjs'

export const workerName = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/)
const peers = z.array(z.object({
  name: workerName,
  port: z.number().int().min(1024).max(65535),
  token: z.string().regex(/^[a-zA-Z0-9_-]{16,256}$/),
}).strict()).max(12)
const health = z.object({ busy: z.boolean(), models: z.array(z.string().max(512)).max(4096) })

// These addresses come only from the operator's environment. Remote runners
// use a private loopback tunnel. Never follow redirects with a pairing secret.
export function workerSettings(raw) {
  if (!raw) return []
  try {
    const spec = peers.parse(JSON.parse(raw))
    if (spec.some(peer => peer.name === 'local')) throw Error()
    for (const field of ['name', 'port'])
      if (new Set(spec.map((s) => s[field])).size !== spec.length) throw Error()
    return spec
  } catch {
    throw Error('Check OPENFAL_WORKERS. Use a JSON list of unique worker names, forwarded ports and pairing tokens.')
  }
}

async function send({ port, token }, message, signal) {
  const response = await fetch('http://127.0.0.1:' + port + '/control', {
    method: 'POST', body: JSON.stringify(message), redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw Error('Worker HTTP ' + response.status)
  }
  return response.json()
}

export function replicas({ workers, drained, wake, change, heartbeat, request = send }) {
  const controller = new AbortController()
  const router = remoteWorkerRouter()
  const slots = new Map(workers.map((peer) => {
    const queue = new PQueue({ concurrency: 1, autoStart: !drained.includes(peer.name) })
    queue.addEventListener('idle', () => wake())
    return [peer.name, { peer, queue, state: 'checking', models: [], lastSeen: null, used: 0 }]
  }))
  const status = (slot) => {
    if (slot.queue.isPaused) return slot.queue.pending ? 'draining' : 'drained'
    if (slot.queue.pending && slot.state === 'offline') return 'stalled'
    if (slot.queue.pending) return slot.task
    return slot.state
  }
  async function call(slot, message, timeout) {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeout)])
    return request(slot.peer, message, signal)
  }
  function setState(slot, state) {
    if (controller.signal.aborted) return
    const wasOffline = slot.state === 'offline'
    slot.state = state
    if (state !== 'offline') slot.lastSeen = Date.now()
    if (wasOffline !== (state === 'offline')) change(slot.peer.name, wasOffline ? 'reconnected' : 'offline')
  }
  async function probe(slot, force = false) {
    if (slot.probe) return slot.probe
    if (!force && router.snapshot(slot.peer.name)?.retryAt > Date.now()) return
    slot.probe = (async () => {
      try {
        const check = health.parse(await call(slot, { action: 'workerCheck' }, 12000))
        slot.models = check.models
        router.observe(slot.peer.name, check)
        setState(slot, check.busy ? 'busy' : 'ready')
        if (!controller.signal.aborted) heartbeat?.(slot.peer.name)
      } catch {
        router.fail(slot.peer.name)
        setState(slot, 'offline')
      } finally {
        slot.probe = null
      }
    })()
    return slot.probe
  }
  async function refresh() {
    await Promise.all(Array.from(slots.values(), slot => probe(slot, true)))
    wake()
    return summary()
  }
  function summary() {
    return Array.from(slots, ([name, slot]) => ({
      name, state: status(slot), health: slot.state, lastSeen: slot.lastSeen, models: slot.models,
      drained: slot.queue.isPaused, job: slot.queue.runningTasks[0]?.id,
    }))
  }
  function perform(slot, config, input, id, ticket) {
    const name = slot.peer.name
    if (status(slot) !== 'ready') throw Error('Worker ' + name + ' is unavailable.')
    slot.task = ticket ? 'warming' : 'running'
    slot.used = Date.now()
    return slot.queue.add(async () => {
      try {
        const reply = await call(slot, {
          action: 'workerRun', dispatchId: ticket ? undefined : id, config: { ...config, workers: [] }, input, ticket,
        }, 20 * 60 * 1000)
        if (typeof reply.image === 'string' && reply.image.length <= 48 * 1024 * 1024 &&
          /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(reply.image)) return reply.image
        throw Error('Invalid result')
      } catch {
        router.fail(slot.peer.name)
        setState(slot, 'offline')
        throw Error(ticket
          ? 'Warm-up failed on ' + name + '. Check the tunnel, token and model. The active revision has not changed.'
          : 'Worker ' + name + ' did not return an image. Check its queue before submitting again.')
      } finally {
        if (!controller.signal.aborted) void probe(slot).then(wake)
      }
    }, { id })
  }
  const timer = slots.size ? setInterval(refresh, 15000).unref() : undefined
  if (slots.size) void refresh()
  return {
    refresh,
    summary,
    receipt(name, id) {
      const slot = slots.get(name)
      if (!slot) throw Error('Reconnect the original worker.')
      return call(slot, { action: 'workerReceipt', id }, 30000)
    },
    drain(name, value) {
      const slot = slots.get(name)
      if (!slot) throw Error('Unknown worker.')
      if (value) slot.queue.pause()
      else slot.queue.start()
      wake()
    },
    async warm(config, prompt, ticket, signal) {
      const targets = config.workers.map((name) => {
        const slot = slots.get(name)
        if (!slot) throw Error('Configure worker ' + name + ' on this runner first.')
        return slot
      })
      await Promise.all(targets.map(slot => probe(slot, true)))
      const blocked = targets.find((slot) => status(slot) !== 'ready' ||
        (config.engine === 'comfyui' && !slot.models.includes(config.model)))
      if (blocked) throw Error('Check worker ' + blocked.peer.name + ' and its installed models in Serverless.')
      // Never publish a partial rollout. Keep each reserved slot until its warm-up completes.
      signal.throwIfAborted()
      function cancel() {
        for (const slot of targets)
          void call(slot, { action: 'cancelCheck', ticket }, 5000).catch(() => {})
      }
      signal.addEventListener('abort', cancel, { once: true })
      try {
        const results = await Promise.allSettled(targets.map(slot =>
          perform(slot, config, { prompt }, 'warm-up', ticket)))
        signal.throwIfAborted()
        const failure = results.find(r => r.status === 'rejected')
        if (failure) throw failure.reason
        if (targets.some(slot => slot.queue.isPaused)) throw Error('A worker was drained during warm-up.')
        return results[0].value
      } finally {
        signal.removeEventListener('abort', cancel)
      }
    },
    choose(names, config = {}) {
      return router.choose(names, {
        engine: config.engine,
        model: config.model,
        ready: name => status(slots.get(name)) === 'ready',
      })
    },
    run(name, config, input, id) {
      return perform(slots.get(name), config, input, id)
    },
    close() {
      clearInterval(timer)
      controller.abort()
    },
  }
}
