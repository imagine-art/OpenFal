import { plan, kinds } from './graph.js'

// An upstream identity changes whenever a node is re-run. Layout edits do not invalidate a result.
export function schedule(graph, cache, changedOnly = false, verifiedAssets = new Set()) {
  const dirty = new Set()
  return plan(graph).map(({ node, source, frames }) => {
    const key = JSON.stringify([
      node.type,
      node.seed,
      node.model,
      node.prompt,
      source,
      frames,
      node.size,
      node.ratio,
      node.seconds,
      node.format,
    ])
    const reuse =
      changedOnly &&
      !dirty.has(source) &&
      !frames.some((id) => dirty.has(id)) &&
      cache.get(node.id)?.key === key &&
      node.type !== 'deployment' &&
      (node.type !== 'asset' || verifiedAssets.has(node.id))
    if (!reuse) dirty.add(node.id)
    return { node, source, frames, key, reuse }
  })
}
export async function execute(
  steps,
  cache,
  modules,
  { report = () => {}, stopped = () => false, signal, requests = new Map(), approvals = new Map(), checkpoint = () => {} } = {},
) {
  const keep = new Set(steps.filter((s) => s.reuse).map((s) => s.node.id))
  for (const id of cache.keys()) if (!keep.has(id)) cache.delete(id)
  const unavailable = new Set()
  const results = [],
    errors = []
  for (const { node, source, frames = [], reuse, key } of steps) {
    if (stopped()) break
    if (unavailable.has(source) || frames.some((id) => unavailable.has(id))) {
      unavailable.add(node.id)
      cache.delete(node.id)
      report(node, 'Skipped')
      continue
    }
    const module = modules[node.type]
    if (!module || module.contract !== 1 || typeof module.run !== 'function' || !module.version)
      throw Error('Missing workflow implementation for ' + node.type)
    try {
      if (!reuse) {
        cache.delete(node.id)
        report(node, 'Running')
        const output = await module.run({
          node,
          input: cache.get(source)?.value,
          frames: frames.map((id) => cache.get(id)?.value),
          stopped,
          signal,
          approval: approvals.get(node.id),
          request: requests.get(node.id),
          track: async (request) => {
            if (request) requests.set(node.id, request)
            else requests.delete(node.id)
            await checkpoint(node.id)
          },
          progress: (msg) => report(node, msg, 'Running'),
        })
        if (
          kinds[node.type].out === 'text' &&
          (typeof output !== 'string' || !output.trim() || output.length > 2000)
        )
          throw Error('Use a prompt of 1–2,000 characters.')
        if (kinds[node.type].out === 'image' && !/^data:image\/(png|jpeg|webp);base64,/.test(output))
          throw Error('Expected PNG, JPEG or WebP data.')
        if (
          (kinds[node.type].out === 'video' || node.type === 'videoOutput') &&
          (!(output instanceof Blob) || !['video/mp4', 'video/webm'].includes(output.type) || !output.size)
        )
          throw Error('Expected a playable MP4 or WebM file.')
        if (
          (kinds[node.type].out === 'audio' || node.type === 'audioOutput') &&
          (!(output instanceof Blob) || output.type !== 'audio/wav' || output.size <= 44)
        )
          throw Error('Expected a WAV recording.')
        if (signal?.aborted || stopped()) {
          report(node, 'Stopped')
          break
        }
        requests.delete(node.id)
        cache.set(node.id, { key, value: output })
        await checkpoint(node.id)
      }
      report(node, reuse ? 'Reused' : 'Done')
      if (node.type === 'audioOutput') results.push({ node, audio: cache.get(node.id).value })
      if (node.type === 'videoOutput') results.push({ node, video: cache.get(node.id).value })
      if (node.type === 'output') results.push({ node, image: cache.get(node.id).value })
    } catch (error) {
      if (stopped() || signal?.aborted) {
        if (error?.message && error.name !== 'AbortError') report(node, error.message, 'Stopped')
        else report(node, 'Stopped')
        break
      }
      unavailable.add(node.id)
      errors.push({ node, error: error.message })
      report(node, error.message, 'Failed')
    }
  }
  return { results, errors }
}
