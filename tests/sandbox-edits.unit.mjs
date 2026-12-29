import { test } from 'node:test'
import assert from 'node:assert/strict'
import { choicesFor, comparisonEngine, isPaid } from '../web/src/sandbox/engine.js'
import { photoTask } from '../web/src/sandbox/photos.js'

test('a local photo comparison maps the crop settings for each look without a prompt, runner or key', async () => {
  const engine = comparisonEngine({})
  const [mono, warm] = choicesFor(photoTask, null, [])
  assert(!isPaid(mono))
  const settings = {
    images: ['photo'], seed: 0, ratio: '9:16', mode: photoTask,
    settings: { [mono.id]: { zoom: 160 }, [warm.id]: { x: 30, y: 60 } },
  }
  const { input } = await engine.prepare(mono, settings)
  assert.deepEqual(input, { width: 576, height: 1024, src: 'photo', style: 'Monochrome', zoom: 160 })
  assert.deepEqual((await engine.prepare(warm, settings)).input,
    { width: 576, height: 1024, src: 'photo', style: 'Warm', x: 30, y: 60 })
  await assert.rejects(engine.prepare(mono, { ...settings, images: [] }), /one picture/)
  await assert.rejects(engine.prepare(mono, { ...settings, images: ['a', 'b'] }), /one picture/)
  settings.settings[mono.id].zoom = 500
  await assert.rejects(engine.prepare(mono, settings), /zoom/)
})

test('a local job cancellation failure tells the user to check the queue', async () => {
  let stopped = false
  const calls = []
  const runner = { async control({ action }) {
    calls.push(action)
    if (action === 'submit') return { id: 'one' }
    if (action === 'result') {
      stopped = true
      return { status: 'queued' }
    }
    throw Error('No connection')
  } }
  const engine = comparisonEngine({ runner })
  await assert.rejects(
    engine.execute({ item: { provider: 'deployment' } }, () => {}, () => stopped),
    /Could not cancel this job/,
  )
  assert.deepEqual(calls, ['submit', 'result', 'cancel'])
})

test('a queued provider request is cancelled by its own ID only when the editor requests it', async () => {
  const cancelled = []
  const operations = {
    async submit() { return 'request-2' },
    async cancel(endpoint, id) { cancelled.push([endpoint, id]) },
  }
  const job = { item: { id: 'provider/model', provider: 'fal' } }
  const trackOnly = comparisonEngine({ operations })
  const editor = comparisonEngine({ operations, cancelSubmitted: true })
  let stopped = false
  const stopAfterSubmitting = () => { stopped = true }
  await assert.rejects(trackOnly.execute(job, stopAfterSubmitting, () => stopped), /Tracking stopped/)
  assert.deepEqual(cancelled, [])
  stopped = false
  await assert.rejects(editor.execute(job, stopAfterSubmitting, () => stopped), /Cancellation requested/)
  assert.deepEqual(cancelled, [['provider/model', 'request-2']])
})

test('stopping a deployment run cancels the job even after it has started', async () => {
  for (const [status, reply, message] of [
    ['running', 'accepts', /Cancellation requested/],
    ['running', 'refuses', /Tracking stopped/],
    ['queued', 'accepts', /Cancelled before rendering/],
  ]) {
    const calls = []
    const engine = comparisonEngine({ runner: {
      async control(body) {
        calls.push(body.action)
        if (body.action === 'submit') return { id: 'job' }
        if (body.action === 'cancel' && reply === 'refuses') throw Error('another worker')
        return { status }
      },
    } })
    const prepared = { item: { provider: 'deployment', model: 'forest' }, input: { prompt: 'owl' } }
    let checks = 0
    await assert.rejects(engine.execute(prepared, () => {}, () => checks++ > 0, {}), message)
    assert.deepEqual(calls, ['submit', 'result', 'cancel'])
  }
})
