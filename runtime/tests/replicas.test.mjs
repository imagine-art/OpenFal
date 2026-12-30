// No network needed. Two queues are connected in-process to exercise rollout and recovery.
import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { platform } from '../control/platform.mjs'
import { workerSettings } from '../control/replicas.mjs'
import { remoteWorkerRouter } from '../control/remote-workers.mjs'

const peers = [{ name: 'coast' }, { name: 'valley' }]
const call = (service, action, body = {}) => service.call({ action, ...body })
const job = (service, id) => call(service, 'result', { id })
const submit = (service, prompt) => call(service, 'submit', { name: 'demo', input: { prompt } }).id
const deploy = (service, prefix, workers = ['coast', 'valley']) =>
  call(service, 'deploy', { name: 'demo', config: { engine: 'landscape', workers, prefix } })
const summary = service => call(service, 'summary')
async function until(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (check()) return
    await wait(5)
  }
  assert.fail('Expected state was never reached')
}

test('remote worker routing follows health, model compatibility and circuit backoff', () => {
  let now = 1000
  const router = remoteWorkerRouter({ now: () => now, cooldown: 100 })
  router.observe('coast', { busy: false, models: ['checkpoint-a'] })
  router.observe('valley', { busy: false, models: ['checkpoint-b'] })
  assert.equal(router.choose(['coast', 'valley'], { engine: 'comfyui', model: 'checkpoint-a' }), 'coast')

  router.fail('coast')
  assert.equal(router.choose(['coast', 'valley'], { engine: 'comfyui', model: 'checkpoint-a' }), undefined)
  assert.equal(router.choose(['coast', 'valley'], { engine: 'comfyui', model: 'checkpoint-b' }), 'valley')
  now += 100
  assert.equal(router.choose(['coast', 'valley'], { engine: 'comfyui', model: 'checkpoint-a' }), undefined)
  router.observe('coast', { busy: false, models: ['checkpoint-a'] })
  assert.equal(router.choose(['coast', 'valley'], { engine: 'comfyui', model: 'checkpoint-a' }), 'coast')
})

function setup(t) {
  const attempts = []
  const offline = new Set()
  const pause = Promise.withResolvers()
  const nodes = new Map(peers.map(({ name }) => [
    name, platform({
      installed: async () => [],
      async execute(engine, input) {
        attempts.push({ name, engine, input })
        if (input.prompt.endsWith('hold')) await pause.promise
        if (input.prompt.startsWith('broken')) throw Error('Deliberate warm-up failure')
        return 'data:image/png;base64,' + Buffer.from(input.prompt).toString('base64')
      },
    }),
  ]))
  const service = platform({
    workers: peers, execute: async () => assert.fail('Remote-only work ran locally'),
    workerRequest({ name }, input) {
      if (offline.has(name)) throw Error('Unreachable')
      return nodes.get(name).call(input)
    },
  })
  t.after(() => {
    pause.resolve()
    service.close()
    for (const peer of nodes.values()) peer.close()
  })
  return { service, attempts, pause, offline }
}

test('replicas warm together, process parallel jobs, drain independently and keep queued revisions', async t => {
  const { service, attempts, pause } = setup(t)
  await deploy(service, 'v1 ')
  assert.equal(attempts.length, 2)
  assert.equal(summary(service).apps[0].rev, 1)
  const jobs = [submit(service, 'hold'), submit(service, 'hold')]
  await until(() => jobs.every(id => job(service, id).status === 'running'))
  assert.deepEqual(jobs.map(id => job(service, id).worker).sort(), ['coast', 'valley'])
  const pending = submit(service, 'waiting')
  call(service, 'drainWorker', { name: 'coast', value: true })
  assert.equal(summary(service).workers[0].state, 'draining')
  call(service, 'pause', { name: 'demo', value: true })
  pause.resolve()
  await until(() => jobs.every(id => job(service, id).status === 'completed'))
  assert.equal(summary(service).workers[0].state, 'drained')
  assert.equal(job(service, pending).status, 'queued')
  await deploy(service, 'v2 ', ['valley'])
  call(service, 'pause', { name: 'demo', value: false })
  await until(() => job(service, pending).status === 'completed')
  assert.equal(job(service, pending).worker, 'valley')
  assert.equal(job(service, pending).rev, 1)
  assert.equal(attempts.at(-1).input.prompt, 'v1 waiting')
  await assert.rejects(deploy(service, 'broken ', ['valley']), /Warm-up failed/)
  assert.equal(summary(service).apps[0].rev, 2)
  await assert.rejects(call(service, 'activate', { name: 'demo', rev: 1 }), /Check worker/)
  call(service, 'drainWorker', { name: 'coast', value: false })
  await call(service, 'activate', { name: 'demo', rev: 1 })
  assert.equal(summary(service).apps[0].rev, 1)
})

test('heartbeat recovery releases waiting work and keeps failed dispatches out of automatic retries', async t => {
  const { service, offline, attempts } = setup(t)
  await deploy(service, 'v1 ', ['coast'])
  offline.add('coast')
  const lost = submit(service, 'lost')
  await until(() => job(service, lost).status === 'failed')
  assert.match(job(service, lost).error, /Check its queue/)
  await call(service, 'refreshWorkers')
  assert.equal(summary(service).workers[0].state, 'offline')
  const waiting = submit(service, 'next')
  const cancelled = submit(service, 'cancel')
  call(service, 'cancel', { id: cancelled })
  await wait(10)
  assert.equal(job(service, waiting).status, 'queued')
  offline.delete('coast')
  await call(service, 'refreshWorkers')
  await until(() => job(service, waiting).status === 'completed')
  assert.equal(job(service, lost).status, 'failed')
  assert.equal(job(service, cancelled).status, 'cancelled')
  assert.equal(attempts.length, 2)
  assert.equal(attempts[1].input.prompt, 'v1 next')
  assert.ok(summary(service).events.some(e => e.id === 'worker/coast' && e.kind === 'reconnected'))
})

test('new jobs fail over to a healthy compatible worker without repeating a dispatch', async t => {
  const { service, offline, attempts } = setup(t)
  await deploy(service, 'v1 ')
  offline.add('coast')
  await call(service, 'refreshWorkers')

  const id = submit(service, 'failover')
  await until(() => job(service, id).status === 'completed')
  assert.equal(job(service, id).worker, 'valley')
  assert.deepEqual(attempts.map(attempt => attempt.name), ['coast', 'valley', 'valley'])
  assert.equal(attempts.at(-1).input.prompt, 'v1 failover')
})

test('worker configuration and tokens stay private and scoped access cannot relay requests', async t => {
  const { service } = setup(t)
  const peer = { name: 'east', port: 8891, token: 'private-worker-token' }
  assert.deepEqual(workerSettings(JSON.stringify([peer])), [peer])
  for (const raw of [[peer, peer], [{ ...peer, url: 'http://other.example' }], [{ ...peer, port: 22 }]]) {
    assert.throws(() => workerSettings(JSON.stringify(raw)), e => !e.message.includes(peer.token))
  }
  await deploy(service, 'v1 ')
  const { secret } = call(service, 'issue', { name: 'demo', label: 'limited' })
  for (const action of ['workerRun', 'workerCheck', 'drainWorker', 'refreshWorkers'])
    assert.throws(() => service.call({ action }, secret), /restricted/)
  await assert.rejects(call(service, 'workerRun', {
    input: { prompt: 'loop' }, config: { workers: ['coast'], engine: 'landscape' },
  }), /cannot forward/)
})

test('the local queue supports drain and resume without peer setup', async t => {
  const service = platform({ execute: async (engine, input) => input.prompt, installed: async () => [] })
  t.after(() => service.close())
  await deploy(service, 'local ', [])
  call(service, 'drainWorker', { name: 'local', value: true })
  assert.equal(summary(service).localWorker.state, 'drained')
  assert.equal((await call(service, 'workerCheck')).busy, true)
  const task = submit(service, 'first')
  await wait(10)
  assert.equal(job(service, task).status, 'queued')
  call(service, 'drainWorker', { name: 'local', value: false })
  await until(() => job(service, task).status === 'completed')
  assert.equal(job(service, task).image, 'local first')
})

test('peer samples are checked, stored for the revision and cancellable by ticket', async t => {
  let paused = false
  const started = Promise.withResolvers()
  const verified = []
  const image = 'data:image/png;base64,cmVwbGljYQ=='
  const verifySample = async (output, input) => {
    assert.equal(output, image)
    verified.push(input.prompt)
    return { width: input.width, height: input.height }
  }
  const node = platform({
    installed: async () => [], verifySample,
    execute: async (engine, input, signal) => {
      if (!paused) return image
      started.resolve()
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    },
  })
  const service = platform({
    workers: peers.slice(0, 1), workerRequest: (peer, msg) => node.call(msg), verifySample,
    execute: async () => assert.fail('Peer sample ran locally'),
  })
  t.after(() => {
    node.close()
    service.close()
  })
  const config = { engine: 'landscape', prefix: 'Night ', workers: ['coast'] }
  await call(service, 'deploy', { name: 'demo', config, sample: 'clouds' })
  assert.deepEqual(verified, ['Night clouds', 'Night clouds'])
  assert.equal(call(service, 'releaseSample', { name: 'demo', rev: 1 }).image, image)
  paused = true
  const ticket = crypto.randomUUID()
  const rollout = call(service, 'deploy', { name: 'demo', config, sample: 'mist', ticket })
  await started.promise
  call(service, 'cancelCheck', { ticket })
  await assert.rejects(rollout, /cancelled/)
  assert.equal(summary(service).apps[0].rev, 1)
})
