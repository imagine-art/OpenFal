import Dexie from 'dexie'

// Only explicit browser saves participate. Never trust job IDs or cached
// provider results from imported graphs, project archives or shared versions.
const db = new Dexie('openfal-workflow-progress')
db.version(1).stores({ runs: 'name', steps: '[name+id],name' })
const stepsFor = (name) => db.steps.where('name').equals(name)
const revision = (graph, registry) => JSON.stringify([
  graph.nodes.map(({ x, y, ...node }) => [node, registry[node.type]?.version]),
  graph.edges,
])

export function workFlowProgress(registry, cache, requests) {
  let saved
  const matches = (graph) => saved && saved.name === graph.name && saved.version === revision(graph, registry)
  const step = (name, id) => ({
    name,
    id,
    request: requests.get(id),
    result: cache.get(id),
  })
  const transaction = (mode, fn) => db.transaction(mode, db.runs, db.steps, fn)
  function reset() {
    saved = undefined
    requests.clear()
  }
  async function open(graph) {
    const name = graph.name
    const version = revision(graph, registry)
    const data = await transaction('r', async () => {
      const run = await db.runs.get(name)
      if (run?.version === version) return { run, steps: await stepsFor(name).toArray() }
      return undefined
    })
    if (!data) return undefined
    const validIds = new Set((graph.nodes || []).map((n) => n.id))
    return () => {
      saved = data.run || { name, version }
      for (const { id, request, result } of data.steps || []) {
        if (!validIds.has(id)) continue
        if (request) requests.set(id, request)
        if (result) cache.set(id, result)
      }
    }
  }
  async function replace(graph, reusable, explicit = false, restart = false) {
    if (!explicit && !matches(graph)) return false
    const name = graph.name
    const previous = saved
    const run = { name, version: revision(graph, registry), token: crypto.randomUUID() }
    const activeIds = new Set((graph.nodes || []).map((n) => n.id))
    const ids = restart ? [] : [...new Set([...reusable, ...requests.keys()])].filter((id) => activeIds.has(id))
    const rows = ids.map((id) => step(name, id))
    await transaction('rw', async () => {
      if (!explicit && (await db.runs.get(name))?.token !== previous?.token) {
        throw Error('Another tab changed this workflow. Reopen it before running.')
      }
      await stepsFor(name).delete()
      await db.runs.put(run)
      if (rows.length) await db.steps.bulkPut(rows)
    })
    saved = run
    return true
  }
  async function checkpoint(id) {
    if (!saved) return
    const { name, token } = saved
    return transaction('rw', async () => {
      if ((await db.runs.get(name))?.token !== token) {
        throw Error('Another copy changed the saved workflow.')
      }
      await db.steps.put(step(name, id))
    })
  }
  async function clear() {
    if (!saved) {
      reset()
      return
    }
    const { name } = saved
    await transaction('rw', async () => {
      await stepsFor(name).delete()
      await db.runs.delete(name)
    })
    reset()
  }
  return { reset, matches, open, replace, checkpoint, clear }
}
