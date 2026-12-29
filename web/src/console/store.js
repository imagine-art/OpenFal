import { periodStart } from '../../../runtime/control/period.mjs'
import { checkBudget, oldest, reservation } from './reservations.js'
import Dexie from 'dexie'
import { validPrice } from '../sandbox/engine.js'
import { outputCount } from '../models/charges.js'
import { addEvent, validRequest } from '../history/lifecycle.js'
import { admit, recoveryState, submissionKey } from '../history/submissions.js'
import { videoRecorder } from './video-history.js'

export const db = new Dexie('openfal-console-v1')
db.version(1).stores({
  runs: 'id,at,provider,state',
  assets: 'id,at,folder',
  policies: 'id',
  projects: 'id,at',
})
db.version(2).stores({ flowVersions: '[name+revision],name,created' })
// Version 3 shipped with either drafts or reservations. Upgrade both in place.
// Keep only the amount, provider, time and local ID for active periods. A
// deleted request log must not silently lift a spending lock.
db.version(4).stores({ drafts: 'id', reservations: 'id,at,provider' }).upgrade(async tx => {
  const rows = await tx.table('runs').where('at').aboveOrEqual(oldest(Date.now())).toArray()
  await tx.table('reservations').bulkPut(rows.filter(r => r.billable).map(reservation).filter(r => r.amount))
})
export const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
})
export const when = (ms) => (ms ? new Date(ms).toLocaleString() : '—')
export const list = (table) => db[table].orderBy('at').reverse().toArray()
export const day = 86400000
export { periodStart }
async function record(row) {
  if (!row.billable) return db.runs.add(row)
  const approved = []
  for (;;) {
    const warnings = await db.transaction('rw', db.runs, db.policies, db.reservations, async () => {
      const all = await db.runs.where('provider').equals(row.provider).toArray()
      admit(row, all)
      const policies = await db.policies.toArray()
      const ledger = await db.reservations.where('provider').equals(row.provider).toArray()
      row.at = row.events[0].at = Date.now()
      const budget = checkBudget(policies, ledger, row, approved)
      if (budget.ask.length) return budget.ask
      if (budget.warnings.length) await db.policies.bulkPut(budget.warnings)
      await db.reservations.where('at').below(oldest(row.at)).delete()
      if (budget.entry.amount) await db.reservations.add(budget.entry)
      await db.runs.add(row)
    })
    if (!warnings) return
    for (const p of warnings) {
      if (!confirm('Estimated ' + p.provider + ' usage will reach the ' + p.period + ' alert of ' +
        usd.format(p.limit) + '. Continue and silence this alert until the next period?'))
        throw Error('Cancelled before submission.')
      approved.push(p)
    }
  }
}
const imagineStates = { pending: 'queued', processing: 'running', completed: 'completed', failed: 'failed' }

// Hash one file at a time. Two distinct files of the same name and size
// should remain distinct, and uploading the same file twice changes its URL.
async function referenceDigests(input, signal) {
  const fields = { ...input }
  for (const [name, value] of Object.entries(input)) {
    const list = Array.isArray(value) ? [...value] : [value]
    for (const [index, file] of list.entries()) {
      if (!(file instanceof Blob)) continue
      signal?.throwIfAborted()
      const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
      list[index] = { type: file.type, digest: Array.from(new Uint8Array(digest)) }
    }
    fields[name] = Array.isArray(value) ? list : list[0]
  }
  return fields
}

// Use the existing reservation transaction for both terminal states and
// recovery. A failed status is a refund. A failed status *check* says nothing
// about the charge, so it must never reach this function.
async function saveImagineStatus(row, result) {
  if ((row.external && row.external !== result.id) || (result.model && result.model !== row.input.model))
    throw Error('The request ID or model does not match this run.')
  if (!Object.hasOwn(imagineStates, result.status)) throw Error('Check this request again for its latest status.')
  const next = imagineStates[result.status]
  // A second tab can receive an older reply after the first tab has finished.
  if (row.external) {
    if (row.state === 'failed' || (row.state === 'completed' && next !== 'completed')) return
    if (row.state === 'running' && next === 'queued') return
    if (row.state === next && result.credits === row.credits &&
        (next !== 'completed' || row.outputs === outputCount(result))) return
  }
  row.external = result.id
  addEvent(row, next)
  if (Number.isFinite(result.credits) && result.credits >= 0) row.credits = result.credits
  if (next === 'completed') row.outputs = outputCount(result)
  if (next === 'failed') {
    row.billable = false
    row.refunded = true
    row.error = 'ImagineArt refunds failed generations. Review your settings before trying again.'
    await db.reservations.delete(row.id)
  }
  await db.runs.put(row)
}

async function rememberImagine(result, id) {
  try {
    const row = await db.transaction('rw', db.runs, db.reservations, async () => {
      const run = id ? await db.runs.get(id) : await db.runs.where('provider').equals('imagineart')
        .filter(r => r.imagineart && r.external === result.id).first()
      if (!run || (id && (run.external || !run.billable))) return
      await saveImagineStatus(run, result)
      return run
    })
    if (!row) return result
    // The status API may omit settings needed to select a finished draft.
    const { duration, resolution, type } = row.input
    return {
      ...result, localRequestId: row.id, type,
      input: { duration: result.input?.duration ?? duration, resolution: result.input?.resolution ?? resolution },
    }
  } catch {
    // Preserve the provider ID even when the browser cannot save it.
    return { ...result, storageWarning: true }
  }
}

export async function reconcileSubmission(id, external, receipt) {
  return db.transaction('rw', db.runs, db.reservations, async () => {
    const row = await db.runs.get(id)
    if (!row) throw Error('This request has been removed.')
    const next = recoveryState(row, external)
    let linked
    if (external) {
      if ((!row.imagineart && row.provider !== 'fal') || !validRequest(row.endpoint, external))
        throw Error('Check the request ID.')
      linked = await db.runs.where('provider').equals(row.provider).filter(
        (item) => (row.imagineart || item.endpoint === row.endpoint) && item.external === external,
      ).first()
      if (linked && !linked.recovered) throw Error('That ID is already linked to another request.')
      if (row.imagineart) {
        if (receipt?.id !== external || receipt.model !== row.input.model)
          throw Error('Choose a generation for this model from your ImagineArt history.')
        delete row.error
        delete row.ended
        return saveImagineStatus(row, receipt)
      }
      if (linked) {
        // Keep observations made in Queue before the original submission was linked.
        row.state = linked.state
        row.events = [...(row.events || []), ...(linked.events || [])]
          .sort((a, b) => a.at - b.at).slice(-30)
        row.ended = linked.ended
        if (linked.charge) row.charge = linked.charge
        if (linked.outputs != null) row.outputs = linked.outputs
        await db.runs.delete(linked.id)
      }
      row.external = external
    } else if (next === 'not submitted') {
      row.billable = false
      await db.reservations.delete(id)
    }
    delete row.error
    if (!linked) addEvent(row, next)
    await db.runs.put(row)
  })
}

export async function saveAsset(data, name, folder = 'Generated', extra = {}) {
  if (!/^data:image\/(?:png|webp|jpeg);base64,/.test(data)) throw Error('Use a PNG, JPEG or WebP image.')
  const id = crypto.randomUUID()
  await db.assets.put({ id, at: Date.now(), data, name, folder, tags: '', ...extra })
  return id
}
export function createRecorder(client, landscape, warn = console.warn) {
  const quotes = new Map()
  async function job(provider, endpoint, input, fn, { direct = false, hosted = false, imagineart } = {}) {
    const id = crypto.randomUUID(),
      at = Date.now()
    const billable = !['browser', 'comfyui', 'editor'].includes(provider)
    const row = {
      id,
      at,
      provider,
      endpoint,
      billable,
      estimate: 0,
      state: 'running',
      events: [{ at, state: 'running' }],
    }
    if (billable) {
      row.submission = await submissionKey(provider, endpoint, input)
      const quote = quotes.get(row.submission)
      if (quote && quote.connection === client.status && at - quote.at < 15 * 60000)
        row.quote = { at: quote.at, total: quote.total }
    }
    if (endpoint === 'fal-ai/flux-lora-fast-training')
      row.training = { trigger: input.trigger, steps: input.steps }
    if (hosted) row.hostedImage = true
    if (imagineart) {
      const { model, type, credits, usd, elements } = imagineart
      const { prompt, resolution, duration, aspect_ratio, seed, style, generate_audio } = imagineart.input
      row.imagineart = true
      row.quote = { at, total: usd, credits }
      row.input = {
        model, type, prompt, resolution, duration, aspect_ratio, seed, style, generate_audio,
        usedReference: !!elements?.length || Object.keys(imagineart.input).some(key => /_urls?$/.test(key)),
      }
    }
    if (!billable || endpoint === provider || hosted)
      row.input = {
        prompt: input.prompt,
        width: input.width,
        height: input.height,
        seed: input.seed,
        model: input.model,
        quality: input.quality,
        strength: input.strength,
        usedReference: !!input.image,
      }
    await record(row)
    let result
    try {
      result = await fn()
      const requestId = imagineart ? result?.id : result?.request_id
      if (billable && !direct && !result?.image && !validRequest(endpoint, requestId || ''))
        throw Error('Missing provider request ID.')
    } catch (e) {
      if ((hosted || provider === 'imagineart') && e.notSubmitted === true) {
        await db.transaction('rw', db.runs, db.reservations, async () => {
          await db.reservations.delete(id)
          await db.runs.update(id, r => {
            r.error = e.message
            r.billable = false
            addEvent(r, 'not submitted')
          })
        })
        throw e
      }
      await db.runs
        .where('id')
        .equals(id)
        .modify((r) => {
          const stopped = provider === 'browser' ? 'cancelled' : 'cancel requested'
          addEvent(r, billable ? 'unconfirmed' : e.name === 'AbortError' ? stopped : 'failed')
          r.error = billable ? 'The provider did not confirm this request. Check its history before retrying.' : e.message
        })
        .catch(() => warn('This error could not be saved in History. Check browser storage.'))
      if (billable) throw Error(e.message + ' Check Requests before trying again. The provider may still charge for this run.')
      throw e
    }
    if (imagineart) return rememberImagine(result, id)
    const patch = {
      state: !direct && result.request_id ? 'queued' : 'completed',
      external: direct ? result.requestId : result.request_id,
      ...(direct && { direct: true, outputs: outputCount(result.data) }),
      ended: Date.now(),
    }
    if (result.image) {
      try {
        patch.asset = await saveAsset(result.image, input.prompt?.slice(0, 70) || endpoint, 'Generated', {
          request: id,
          ...(provider === 'browser' && input.photo ? { landscape: { photo: input.photo, opacity: input.opacity } } : {}),
        })
      } catch {
        patch.error = 'Could not save to Assets. Download the result now and check browser storage.'
        warn(patch.error)
      }
    }
    await db.runs
      .where('id')
      .equals(id)
      .modify((r) => {
        Object.assign(r, patch)
        addEvent(r, patch.state)
      })
      .catch(() => warn(result.request_id
        ? 'History could not save this request. Keep its ID to reopen it in Queue. ' + result.request_id
        : 'Could not update History. Check Assets or download the current result.'))
    return patch.asset ? { ...result, assetId: patch.asset } : result
  }
  return {
    get status() {
      return client.status
    },
    agent: client.agent,
    localApp: client.localApp,
    imagineartUpload: client.imagineartUpload,
    imagineartResult: client.imagineartResult,
    async imagineart(body, signal, originalInput) {
      if (body.action === 'submit') {
        if (!client.localApp || !client.status)
          throw Error('Open the local app and reconnect to use ImagineArt.')
        if (body.confirmed !== true || ![body.credits, body.usd].every(n => Number.isFinite(n) && n >= 0))
          throw Error('Check the price and confirm the total before submitting.')
        const connection = client.status.imageConnection || client.status
        // Quote changes and fresh upload links must not bypass the hold on an
        // unconfirmed submission. Only digests of uploaded files are recorded.
        const input = originalInput ? await referenceDigests(originalInput, signal) : body.input
        signal?.throwIfAborted()
        const submitted = { type: body.type, input, elements: body.elements || [] }
        return job('imagineart', 'imagineart/' + body.model, submitted, () => {
          if (signal?.aborted || connection !== (client.status?.imageConnection || client.status))
            throw Object.assign(Error(signal?.aborted ? 'Cancelled before submission.' :
              'The connection changed. Check the account again.'), { notSubmitted: true })
          return client.imagineart(body, signal)
        }, { imagineart: body })
      }
      const result = await client.imagineart(body, signal)
      if (body.action !== 'status') return result
      if (result.id !== body.id) throw Error('The response did not match this request. Resume checks later.')
      return rememberImagine(result)
    },
    async hosted(body, model) {
      if (body.action === 'submit') {
        const endpoint = body.provider === 'imagineart' ? 'imagineart/' + model : model
        const connection = client.status?.imageConnection || client.status
        return job(body.provider, endpoint, { ...body, model }, () => {
          // Recording can wait on another tab's spending lock. Re-check the
          // pairing before any prompt or image leaves the browser.
          if (connection !== (client.status?.imageConnection || client.status))
            throw Object.assign(Error('The connection changed. Check the account again.'), { notSubmitted: true })
          return client.hosted(body)
        }, { hosted: true })
      }
      const result = await client.hosted(body)
      if (!body.requestId) return result
      try {
        const row = await db.runs.where('provider').equals(body.provider)
          .filter(r => r.hostedImage && r.external === body.requestId).first()
        if (row) {
          if (result.image && !row.asset)
            row.asset = await saveAsset(result.image, row.input.prompt.slice(0, 70), 'Generated', { request: row.id })
          addEvent(row, result.state)
          await db.runs.update(row.id, {
            asset: row.asset, events: row.events, state: row.state, ended: row.ended,
            ...(result.image && { outputs: 1 }),
          })
        } else if (result.image) await saveAsset(result.image, 'Recovered ' + body.provider)
      } catch {
        result.storageWarning = true
      }
      return result
    },
    localTrain: client.localTrain,
    async train(body) {
      const endpoint = 'fal-ai/flux-lora-fast-training'
      const call = () => client.media({ ...body, kind: 'train' })
      if (body.action === 'submit')
        return job('fal', endpoint, body, async () => {
          const { requestId } = await call()
          if (!requestId) throw Error('No training ID received. Check your provider history before trying again.')
          return { request_id: requestId }
        })
      const result = await call()
      await db.runs
        .filter((row) => row.endpoint === endpoint && row.external === body.requestId)
        .modify(row => addEvent(row, body.action === 'cancel' || result.status === 'Cancellation requested' ? 'cancel requested' : result.status))
        .catch(() => { result.warning = 'The request log could not be updated. Keep the training ID.' })
      return result
    },
    sdkGrants: client.sdkGrants,
    gpu: client.gpu,
    deviceStatus: client.deviceStatus,
    localVideo: videoRecorder(client, db.runs, warn),
    upscale: client.upscale,
    setupUpscaler: client.setupUpscaler,
    checkComfy: client.checkComfy,
    async estimate(body) {
      const key = await submissionKey('fal', body.endpoint, body.input)
      quotes.delete(key)
      const connection = client.status
      const response = await client.estimate(body)
      const total = validPrice(response)
      if (total !== null) {
        if (quotes.size >= 50) quotes.delete(quotes.keys().next().value)
        quotes.set(key, { at: Date.now(), total, connection })
      }
      return response
    },
    platform: client.platform,
    assetLinks: client.assetLinks,
    workflows: client.workflows,
    streamWorkflow: (body, signal, receive) =>
      job('fal', body.endpoint, body.input, () => client.streamWorkflow(body, signal, receive), { direct: true }),
    realtime: client.realtime,
    streamFrames: client.streamFrames,
    control: client.control,
    refresh: client.refresh,
    open: client.open,
    async render(body, options = {}) {
      if (body.provider === 'sprite' || body.model === 'mini-pixel-art/l-p1') {
        const { spriteData } = await import('../pixel/client.js')
        const result = await job('browser', 'mini-pixel-art/l-p1', body, async () => ({
          image: await spriteData({ ...body, ...options }),
        }))
        return options.withAsset ? result : result.image
      }
      const result = await job('browser', 'browser', body, async () => ({ image: await landscape(body) }))
      return options.withAsset ? result : result.image
    },
    generate: (body, signal) => job(body.provider, body.provider, body, () => client.generate(body, signal)),
    async inference(body, signal) {
      if (body.action === 'run') return job('fal', body.endpoint, body.input, () => client.inference(body, signal), { direct: true })
      if (body.action === 'submit') return job('fal', body.endpoint, body.input, () => client.inference(body))
      const res = await client.inference(body)
      const state =
        body.action === 'result'
          ? 'completed'
          : body.action === 'cancel'
            ? 'cancel requested'
            : res.status?.toLowerCase()
      if (state)
        await db.runs
          .filter((r) => r.external === body.requestId && r.endpoint === body.endpoint)
          .modify((r) => {
            addEvent(r, state)
            if (body.action === 'result') r.outputs = outputCount(res.data)
          })
          .catch(() => warn('Could not update History. Keep your request ID to check progress in Queue.'))
      return res
    },
  }
}
export function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export const exportJSON = (v, name) =>
  download(new Blob([JSON.stringify(v, null, 2)], { type: 'application/json' }), name + '.json')
