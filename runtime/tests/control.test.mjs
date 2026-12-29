import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { platform } from '../control/platform.mjs'
import { runner } from '../server.mjs'

test('queue persists, pins revisions, supports drain, cancellation and guarded rollback', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'openfal-'))
  const events = []
  let available = false
  const options = {
    file: join(dir, 'db'),
    execute: async (e, i) => i.prompt,
    installed: async () => [],
    available: () => available,
    notify: async (e) => events.push(e),
  }
  let service = platform(options)
  const call = (action, input = {}) => service.call({ action, ...input })
  t.after(async () => {
    service.close()
    await rm(dir, { recursive: true })
  })
  const name = 'studio'
  await call('deploy', { name, config: { engine: 'landscape', prefix: 'one:' } })
  const { id } = call('submit', { name, input: { prompt: 'night' } })
  const next = call('submit', { name, input: { prompt: 'forest' } })
  call('cancel', { id: next.id })
  await call('deploy', { name, config: { engine: 'landscape', prefix: 'two:' } })
  await assert.rejects(call('deploy', { name, config: { engine: 'comfyui', model: 'absent' } }))
  assert.equal(call('summary').apps[0].rev, 2)
  call('pause', { name, value: true })
  assert.throws(() => call('submit', { name, input: { prompt: 'blocked' } }))
  service.close()
  available = true
  service = platform(options)
  assert.equal(call('result', { id }).status, 'queued')
  call('pause', { name, value: false })
  for (let i = 0; i < 50 && call('result', { id }).status !== 'completed'; i++) await wait(20)
  assert.equal(call('result', { id }).image, 'one:night')
  assert.equal(call('result', { id: next.id }).status, 'cancelled')
  await call('activate', { name, rev: 1 })
  assert.equal(call('summary').apps[0].rev, 1)
  await call('replay', { idx: events[0].idx })
  assert.equal(events.at(-1).idx, events[0].idx)
  call('remove', { id })
  assert.throws(() => call('result', { id }))
})
test('a second runner cannot interrupt or take the jobs of a running one', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'openfal-'))
  const file = join(dir, 'db')
  let finish
  const options = {
    file,
    installed: async () => [],
    execute: (engine, input) =>
      input.prompt === 'first' ? new Promise((resolve) => (finish = resolve)) : 'image',
  }
  const service = platform(options)
  let next
  t.after(async () => {
    next?.close()
    await rm(dir, { recursive: true })
  })
  const status = (id) => service.call({ action: 'result', id }).status
  await service.call({ action: 'deploy', name: 'studio', config: { engine: 'landscape' } })
  const submit = (prompt) => service.call({ action: 'submit', name: 'studio', input: { prompt } }).id
  const first = submit('first')
  const second = submit('second')
  for (let i = 0; i < 50 && !finish; i++) await wait(20)
  assert.throws(() => platform(options), { code: 'RUNNER_ACTIVE' })
  await wait(50)
  assert.equal(status(first), 'running')
  assert.equal(status(second), 'queued')
  finish('image')
  for (let i = 0; i < 50 && status(second) !== 'completed'; i++) await wait(20)
  assert.equal(status(first), 'completed')
  assert.equal(status(second), 'completed')
  assert.equal(service.call({ action: 'result', id: first }).error, null)
  service.close()
  next = platform(options)
  assert.equal(next.call({ action: 'result', id: second }).status, 'completed')
})
test('restricted bearer can only submit to one endpoint, real CPU job renders and keys revoke', async (t) => {
  const s = runner('owner', { env: {} })
  await new Promise((r) => s.listen(0, '127.0.0.1', r))
  t.after(() => s.close())
  const post = async (body, secret = 'owner') => {
    const res = await fetch('http://127.0.0.1:' + s.address().port + '/control', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + secret, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw Error('HTTP ' + res.status)
    return res.json()
  }
  for (const name of ['one', 'two']) await post({ action: 'deploy', name, config: { engine: 'landscape' } })
  const { secret } = await post({ action: 'issue', name: 'one', label: 'test' })
  await assert.rejects(post({ action: 'summary' }, secret))
  const job = { action: 'submit', name: 'one', input: { prompt: 'ocean' } }
  await assert.rejects(post({ ...job, name: 'two' }, secret))
  const { id } = await post(job, secret)
  await assert.rejects(post({ action: 'result', id }, secret))
  const [key] = (await post({ action: 'summary' })).keys
  assert.equal(key.secret, undefined)
  await post({ action: 'revoke', id: key.id })
  await assert.rejects(post(job, secret), /401/)
  for (let i = 0; i < 60; i++) {
    const res = await post({ action: 'result', id })
    if (res.status === 'completed') return assert.ok(res.image.startsWith('data:image/png;base64,iVBOR'))
    await wait(50)
  }
  assert.fail('CPU render failed')
})
