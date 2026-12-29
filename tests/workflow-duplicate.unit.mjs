import test from 'node:test'
import assert from 'node:assert/strict'
import { duplicatePlan } from '../web/src/workflows/duplicate.js'
import { template, readGraph } from '../web/src/workflows/graph.js'

test('copies settings and all input ports while leaving outputs and original state alone', () => {
  const graph = template('story')
  const before = structuredClone(graph)
  const original = readGraph(graph).nodes.find(n => n.id === 4)
  const copy = duplicatePlan(graph, 4, 10)
  assert.deepEqual(copy.edges, [[1, 10], [3, 10, 2], [2, 10, 3]])
  assert.deepEqual({ ...copy.node, id: original.id, x: original.x, y: original.y }, original)
  assert.notEqual(copy.node.x, original.x)
  assert.deepEqual(graph, before)
  readGraph({ ...graph, nodes: [...graph.nodes, copy.node], edges: [...graph.edges, ...copy.edges] })
})
test('preserves a prompt with no incoming connections, without copying downstream results', () => {
  const graph = template('story')
  const copy = duplicatePlan(graph, 1, 8)
  assert.equal(copy.node.prompt, graph.nodes[0].prompt)
  assert.deepEqual(copy.edges, [])
  assert.equal(copy.node.id, 8)
})
test('rejects missing or reused IDs and graph overflow', () => {
  const graph = template('story')
  assert.throws(() => duplicatePlan(graph, 123, 8), /no longer exists/)
  assert.throws(() => duplicatePlan(graph, 1, 4), /new node ID/)
  const full = { ...graph, nodes: Array.from({length: 32}, (_, i) => ({id: i + 1, x: 0, y: 0, type: 'prompt'})), edges: [] }
  assert.throws(() => duplicatePlan(full, 1, 33), /32 nodes/)
})
test('keeps the new card within document bounds', () => {
  const graph = template('story')
  graph.nodes[0].x = 99999
  graph.nodes[0].y = 99999
  const { node } = duplicatePlan(graph, 1, 8)
  assert.ok(Math.abs(node.x) < 100000 && Math.abs(node.y) < 100000)
})
