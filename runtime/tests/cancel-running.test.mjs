import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as tick, setTimeout as sleep } from 'node:timers/promises'
import { platform } from '../control/platform.mjs'
import { httpQueue } from '../control/http-queue.mjs'

// A renderer that runs until the test settles it.
function renderer() {
  const jobs = []
  return {
    jobs,
    execute(engine, input, signal) {
      return new Promise((resolve, reject) => {
        jobs.push({ input, signal, resolve, reject })
      })
    },
    async started(count) {
      // The queue's own timer does not keep the process alive, so wait on one that does.
      while (jobs.length < count) await sleep(5)
      return jobs[count - 1]
    },
  }
}

async function setup(t) {
  const render = renderer()
  const control = platform({ execute: render.execute })
  t.after(() => control.close())
  await control.call({ action: 'deploy', name: 'forest', config: { engine: 'landscape' } })
  const submit = (prompt) => control.call({ action: 'submit', name: 'forest', input: { prompt } }).id
  const job = (id) => control.call({ action: 'result', id })
  return { control, render, submit, job }
}

test('a running job stays running until the renderer stops, then the next one starts', async (t) => {
  const { control, render, submit, job } = await setup(t)
  const first = submit('one')
  const second = submit('two')
  const run = await render.started(1)
  assert.deepEqual(control.call({ action: 'cancel', id: first }), { id: first, stopping: true })
  assert.equal(run.signal.aborted, true)
  assert.equal(job(first).status, 'running')
  assert.equal(job(first).stopping, true)
  assert.equal(control.call({ action: 'summary' }).jobs.find((j) => j.id === first).stopping, true)
  assert.equal(control.active, true)
  assert.equal(job(second).status, 'queued')

  run.reject(run.signal.reason)
  await render.started(2)
  assert.equal(job(first).status, 'cancelled')
  assert.equal(job(first).error, null)
  assert.equal(job(first).stopping, undefined)
  assert.equal(job(second).status, 'running')
  assert.throws(() => control.call({ action: 'cancel', id: first }), /waiting or running/)
})

test('an unconfirmed stop is a failure, and a render that already finished is kept', async (t) => {
  const { control, render, submit, job } = await setup(t)
  const stuck = submit('one')
  const run = await render.started(1)
  control.call({ action: 'cancel', id: stuck })
  run.reject(Error('Open the local queue and stop this job there.'))
  await tick()
  assert.equal(job(stuck).status, 'failed')
  assert.match(job(stuck).error, /stop this job there/)

  const late = submit('two')
  const finishing = await render.started(2)
  control.call({ action: 'cancel', id: late })
  finishing.resolve('data:image/png;base64,AA==')
  await tick()
  assert.equal(job(late).status, 'completed')
  assert.equal(job(late).image, 'data:image/png;base64,AA==')
})

test('the queue route accepts cancellation of a running job', async (t) => {
  const { control, render } = await setup(t)
  const handle = (method, path) =>
    httpQueue.handle({
      method,
      path,
      port: 8789,
      control,
      read: () => ({ prompt: 'test' }),
      res: { setHeader() {} },
      reply: (code, data) => ({ code, data }),
    })
  const { data } = await handle('POST', '/local/forest')
  const run = await render.started(1)
  const cancel = new URL(data.cancel_url).pathname
  assert.equal((await handle('PUT', cancel)).code, 202)
  assert.equal((await handle('GET', new URL(data.status_url).pathname)).data.status, 'IN_PROGRESS')
  run.reject(run.signal.reason)
  await tick()
  assert.equal((await handle('GET', new URL(data.status_url).pathname)).code, 410)
  assert.equal((await handle('PUT', cancel)).code, 409)
})
