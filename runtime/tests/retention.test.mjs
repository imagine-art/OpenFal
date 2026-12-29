import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { platform } from '../control/platform.mjs'

function setup(t) {
  const directory = mkdtempSync(join(tmpdir(), 'openfal-retention-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const file = join(directory, 'control.sqlite')
  return (options) => platform({ file, installed: async () => [], execute: async () => '', ...options })
}
const submit = (control) => control.call({ action: 'submit', name: 'art', input: { prompt: 'x' } }).id
const statuses = (control) => control.call({ action: 'summary' }).jobs.map((job) => job.status).sort()

test('keeps jobs by default, and removes only ended ones once they are old', async (t) => {
  const start = setup(t)
  const first = start()
  await first.call({ action: 'deploy', name: 'art', config: { engine: 'landscape' } })
  submit(first)
  await wait(100)
  first.call({ action: 'pause', name: 'art', value: true })
  first.call({ action: 'pause', name: 'art', value: false })
  first.close()

  const second = start({ available: () => false })
  submit(second)
  assert.deepEqual(statuses(second), ['completed', 'queued'])
  second.close()
  await wait(100)

  // 0.000001 days is under 0.1 seconds.
  const third = start({ available: () => false, retentionDays: '0.000001' })
  t.after(() => third.close())
  assert.deepEqual(statuses(third), ['queued'])
  assert.equal(third.call({ action: 'summary' }).apps.length, 1)
})

test('removes jobs that expire while the runner is running', async (t) => {
  const control = setup(t)({ retentionDays: '0.000001' })
  t.after(() => control.close())
  await control.call({ action: 'deploy', name: 'art', config: { engine: 'landscape' } })
  const id = submit(control)
  await wait(400)
  assert.throws(() => control.call({ action: 'result', id }), /Unknown request/)
})

test('refuses a retention period it cannot read', (t) => {
  const start = setup(t)
  for (const retentionDays of ['seven', '0', '-1'])
    assert.throws(() => start({ retentionDays }), /OPENFAL_RETENTION_DAYS/)
})

test('keeps an interrupted job, which still needs review', async (t) => {
  const start = setup(t)
  const first = start({ execute: () => new Promise(() => {}) })
  await first.call({ action: 'deploy', name: 'art', config: { engine: 'landscape' } })
  const id = submit(first)
  await wait(100)
  first.close()
  await wait(100)

  const second = start({ retentionDays: '0.000001' })
  t.after(() => second.close())
  await wait(200)
  assert.equal(second.call({ action: 'result', id }).status, 'interrupted')
})
