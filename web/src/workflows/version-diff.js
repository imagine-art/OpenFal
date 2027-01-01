import { readGraph } from './graph.js'

const scalar = (value) => value === undefined ? null : value
const canonical = (value) => {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]))
  return scalar(value)
}
const equal = (a,b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))
function changedKeys(a,b) {
  return [...new Set([...Object.keys(a),...Object.keys(b)])].sort().filter(key => !equal(a[key],b[key]))
}
const mapNodes = graph => new Map(graph.nodes.map(node => [node.id,node]))
const edgeMap = graph => new Map(graph.edges.map(([from,to,port=1])=>[`${from}:${to}:${port}`,{from,to,port}]))
function differences(a,b) {
  return {
    added: [...b.keys()].filter(key=>!a.has(key)).map(key=>b.get(key)),
    removed: [...a.keys()].filter(key=>!b.has(key)).map(key=>a.get(key)),
  }
}
function namedChanges(before,after) {
  const a = before ?? {}, b = after ?? {}
  return changedKeys(a,b).map(name=>({name, change: !Object.hasOwn(a,name) ? 'added' : !Object.hasOwn(b,name) ? 'removed' : 'changed'}))
}
const step = node=>({id:node.id,type:node.type})
/** Compare immutable releases by stable node ID, normalized port and field name.
 * Never copy prompt values, asset references, input defaults or results into the diff.
 */
export function compareVersions(before,after) {
  if (!before || !after || before.name !== after.name || before.revision === after.revision) throw Error('Choose two different versions of the same workflow.')
  const a = readGraph(before.graph), b = readGraph(after.graph)
  const byA = mapNodes(a), byB = mapNodes(b)
  const nodes = differences(byA,byB)
  const settings = [], layout = []
  for (const [id, old] of byA) {
    const next = byB.get(id)
    if (!next) continue
    const fields = changedKeys(old,next).filter(key=>!['x','y','id'].includes(key))
    if (fields.length) settings.push({id, beforeType:old.type, afterType:next.type, fields})
    if (old.x!==next.x || old.y!==next.y) layout.push({id,type:next.type})
  }
  const wires = differences(edgeMap(a),edgeMap(b))
  const approvalMap = release => Object.fromEntries((release.approvals ?? []).map(row=>[String(row.step),{provider:row.provider,endpoint:row.endpoint}]))
  return {
    before: {name:before.name,revision:before.revision}, after:{name:after.name,revision:after.revision},
    graphNameChanged:a.name!==b.name,
    nodes:{added:nodes.added.map(step),removed:nodes.removed.map(step),settings,layout},
    wires,
    inputs:namedChanges(before.input?.properties,after.input?.properties),
    outputs:namedChanges(before.output?.properties,after.output?.properties),
    modules:namedChanges(before.pins,after.pins),
    paid:namedChanges(approvalMap(before),approvalMap(after)),
  }
}
