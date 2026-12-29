import { test } from 'node:test'
import assert from 'node:assert/strict'
import comfyui from '../adapters/comfyui.mjs'

const model = 'sd.safetensors'
const input = { model, prompt: 'a lighthouse', width: 512, height: 512, seed: 1 }

// A stand-in for ComfyUI. `history` decides what each status request returns.
function fake(t, history) {
  const calls = { prompt: 0, history: 0 }
  let save
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const { pathname } = new URL(url)
    if (pathname.startsWith('/object_info/')) {
      const name = pathname.split('/').at(-1)
      const required = name === 'CheckpointLoaderSimple' ? { ckpt_name: [[model]] } : {}
      return Response.json({ [name]: { python_module: 'nodes', input: { required } } })
    }
    if (pathname === '/prompt') {
      calls.prompt++
      const graph = JSON.parse(init.body).prompt
      save = Object.keys(graph).find((id) => graph[id].class_type === 'SaveImage')
      return Response.json({ prompt_id: 'job-1' })
    }
    const done = { 'job-1': { outputs: { [save]: { images: [{ filename: 'out.png' }] } } } }
    return history(++calls.history, done)
  })
  return calls
}

test('keeps waiting when a status request fails and the render carries on', async (t) => {
  const calls = fake(t, (n, done) => {
    if (n <= 4) {
      if (n % 2) throw new DOMException('timed out', 'TimeoutError')
      return new Response('', { status: 500 })
    }
    return Response.json(n < 8 ? {} : done)
  })
  assert.match(await comfyui.generate(input, 1), /\/view\?filename=out\.png/)
  assert.equal(calls.prompt, 1)
  assert.equal(calls.history, 8)
})

test('gives up after five failed status requests in a row', async (t) => {
  const calls = fake(t, () => {
    throw new TypeError('fetch failed')
  })
  await assert.rejects(comfyui.generate(input, 1), /Lost contact with ComfyUI/)
  assert.equal(calls.history, 5)
  assert.equal(calls.prompt, 1)
})
