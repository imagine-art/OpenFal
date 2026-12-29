import { snapshot, streamJob, imageResult } from './streams.mjs'

// Queue protocol for locally deployed slugs. Only the control plane owns job state.
const pathPattern = /^\/local\/([a-z][a-z0-9-]{0,47})(?:\/requests\/([a-f0-9-]{36})(?:\/(status|cancel|status\/stream))?|\/(stream))?$/
const notFound = { error: 'Unknown endpoint or request.' }
export const httpQueue = {
  contract: 1,
  version: '1.0.0',
  async handle({ method, path, port, read, control, reply, res }) {
    const url = new URL('http://127.0.0.1:' + port + path)
    const match = pathPattern.exec(url.pathname)
    if (!match) return reply(404, notFound)
    const [, name, request, op, inference] = match
    if (!request && method !== 'POST') return reply(405, { error: 'Use POST to submit.' })
    if (request && method !== (op === 'cancel' ? 'PUT' : 'GET'))
      return reply(405, { error: 'Invalid method.' })
    const call = (action, fields) => control.call({ action, ...fields })
    const id = request || call('submit', { name, input: await read() }).id
    let job
    try {
      job = call('result', { id })
    } catch {
      return reply(404, notFound)
    }
    if (job.name !== name) return reply(404, notFound)
    res.setHeader('x-fal-request-id', id)
    const target = url.origin + '/local/' + name + '/requests/' + id
    const response = {
      request_id: id,
      response_url: target,
      status_url: target + '/status',
      cancel_url: target + '/cancel',
    }
    const logs = url.searchParams.get('logs') === '1'
    if (op === 'cancel') {
      try {
        call('cancel', { id })
      } catch (error) {
        return reply(409, { error: error.message })
      }
      return reply(202, { status: 'CANCELLATION_REQUESTED', request_id: id })
    }
    if (job.status === 'cancelled') return reply(410, { ...response, error: 'Request cancelled.' })
    if (['interrupted', 'failed'].includes(job.status)) return reply(422, { ...response, error: job.error })
    if (inference || op === 'status/stream')
      return streamJob({
        res, control, job, response, logs, inference, chunks: url.searchParams.get('chunks') === '1',
      })
    if (!request || op === 'status') {
      return reply(200, { ...response, ...snapshot(job, control, logs) })
    }
    if (job.status !== 'completed') return reply(409, { ...response, error: 'Wait for completion.' })
    return reply(200, imageResult(job))
  },
}
