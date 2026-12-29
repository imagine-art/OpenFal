import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { platform } from '../control/platform.mjs'

test('announces a job cut off by a restart as failed, once', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'openfal-interrupted-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const seen = []
  const start = (execute) => platform({
    file: join(directory, 'control.sqlite'),
    execute,
    installed: async () => [],
    notify: async (entry) => (seen.push([entry.id, entry.kind]), 200),
  })
  const settle = () => wait(100)

  const first = start(() => new Promise(() => {}))
  await first.call({ action: 'deploy', name: 'art', config: { engine: 'landscape' } })
  const { id } = first.call({ action: 'submit', name: 'art', input: { prompt: 'x' } })
  await settle()
  first.close()
  assert.deepEqual(seen.filter(([key]) => key === id), [[id, 'queued'], [id, 'running']])

  for (let restart = 0; restart < 2; restart++) {
    const next = start(async () => '')
    await settle()
    assert.equal(next.call({ action: 'result', id }).status, 'interrupted')
    next.close()
  }
  assert.deepEqual(seen.filter(([key]) => key === id), [[id, 'queued'], [id, 'running'], [id, 'failed']])
})
