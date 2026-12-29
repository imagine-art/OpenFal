import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readGraph, template } from '../web/src/workflows/graph.js'
import { schedule } from '../web/src/workflows/execute.js'
import { runPreview } from '../web/src/workflows/run-preview.js'

test('full and incremental previews follow the execution scheduler without touching cache or requests', () => {
  const graph = readGraph(template('movie'))
  const cache = new Map(schedule(graph, new Map()).map(s => [s.node.id, { key: s.key, value: 'result' }]))
  const requests = new Map([[4, { id: 'paid-request' }]])
  const snapshot = [...cache]
  assert.equal(runPreview(graph, cache, requests, false).possiblePaid, 1)
  const incremental = runPreview(graph, cache, requests, true)
  assert.equal(incremental.reused, graph.nodes.length)
  assert.equal(incremental.possiblePaid, 0)
  graph.nodes.find(n => n.id === 3).prompt = 'New motion'
  const changed = runPreview(graph, cache, requests, true)
  assert.equal(changed.possiblePaid, 1)
  assert.equal(changed.pending, 1)
  assert.deepEqual(changed.steps.map(s => s.reuse), schedule(graph, cache, true).map(s => s.reuse))
  assert.deepEqual([...cache], snapshot)
  assert.equal(requests.size, 1)
})

test('missing and changed saved images invalidate the dependent steps; unchanged originals are reusable', () => {
  const raw = template('photo')
  raw.nodes[0].model = 'my-picture'
  const graph = readGraph(raw)
  const data = 'data:image/png;base64,YQ=='
  const cache = new Map(schedule(graph, new Map()).map(s => [s.node.id, { key: s.key, value: data }]))
  const good = new Map([['my-picture', { data }]])
  const bad = new Map([['my-picture', {data: 'data:image/png;base64,Yg==' }]])
  assert.equal(runPreview(graph, cache, new Map(), true, good).reused, 4)
  assert.equal(runPreview(graph, cache, new Map(), true, bad).reused, 0)
  const result = runPreview(graph, cache, new Map(), true)
  assert.equal(result.missing, 1)
  assert.equal(result.reused, 0)
  assert.equal(result.steps[0].missing, true)
})

test('a malformed workflow cannot be mistaken for a safe preview', () => {
  const graph = readGraph(template('variants'))
  graph.edges[1] = [1, 3]
  assert.throws(() => runPreview(graph, new Map()), /Incompatible/)
})
