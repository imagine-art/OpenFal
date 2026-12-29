import { readGraph } from './graph.js'

// Duplicate only the typed settings and incoming edges. Results, job IDs and
// outgoing connections belong to the original node, never to this new branch.
export function duplicatePlan(raw, id, newId) {
  const graph = readGraph(raw)
  const original = graph.nodes.find(n => n.id === id)
  if (!original) throw Error('The source node no longer exists.')
  if (graph.nodes.length >= 32) throw Error('This workflow already has 32 nodes.')
  if (!Number.isSafeInteger(newId) || newId < 1 || graph.nodes.some(n => n.id === newId)) throw Error('Choose a new node ID.')
  const clamp = n => Math.min(99999, Math.max(-99999, n))
  const direction = original.x < 99000 ? 1 : -1
  // Put the new card to the side, offset vertically from the existing one.
  const node = { ...original, id: newId, x: clamp(original.x + direction * 300), y: clamp(original.y + (original.y < 99000 ? 72 : -72)) }
  const edges = graph.edges.filter(([, to]) => to === id)
    .map(([from, , port = 1]) => port === 1 ? [from, newId] : [from, newId, port])
  // Validate the entire prospective graph before touching the editor.
  readGraph({ ...graph, nodes: [...graph.nodes, node], edges: [...graph.edges, ...edges] })
  return { node, edges }
}
