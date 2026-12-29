// The key and provider SDK stay in the paired runner. Stopping checks is local:
// ImagineArt's delete operation removes history and does not cancel a job.
export const connected = runner => runner.localApp && runner.status?.imagineart === 1 &&
  runner.status.providers?.includes('imagineart')

export function checkLink(value, maxLength = 2048) {
  const url = URL.canParse(value) ? new URL(value) : null
  if (typeof value !== 'string' || value.length > (maxLength ?? 2048) ||
      !/^https:\/\//i.test(value) || !url || url.username || url.password)
    throw Error('Use a public HTTPS link without login details, up to ' + (maxLength ?? 2048) + ' characters.')
  return value
}

function wait(ms, signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const stop = () => { clearTimeout(timer); reject(signal.reason) }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })
}

export async function runImagineArt(runner, {
  model, input, elements = [], measures = {}, price, id, signal = new AbortController().signal,
  onProgress = () => {}, onAccepted,
}) {
  const connection = () => runner.status?.imageConnection || runner.status
  const original = connection()
  const check = () => {
    signal.throwIfAborted()
    if (!connected(runner) || original !== connection())
      throw Error('Reconnect the same ImagineArt account, then check your request.')
  }
  check()
  let type = model?.type
  let next = 0
  if (!id) {
    // The caller has displayed and confirmed this quote before any file leaves
    // the device. The runner rechecks it before sending the paid request.
    if (!model || !input || !Number.isFinite(price?.credits) || !Number.isFinite(price?.usd))
      throw Error('Review the model and price before sending.')
    const values = { ...input }
    const total = Object.values(input).flat().filter(item => item instanceof Blob).length
    let count = 0
    const upload = async value => {
      if (!(value instanceof Blob)) return checkLink(value)
      check()
      onProgress('Uploading file ' + (++count) + ' of ' + total + '…', undefined, 'upload')
      const { url } = await runner.imagineartUpload(value, signal)
      return checkLink(url)
    }
    for (const { kind, name } of model.inputs) {
      if (!Object.hasOwn(input, name)) continue
      if (kind === 'url') values[name] = await upload(input[name])
      if (kind === 'url_list') {
        values[name] = []
        for (const file of input[name]) values[name].push(await upload(file))
      }
    }
    check()
    onProgress('Sending to ImagineArt…', undefined, 'send')
    const receipt = await runner.imagineart({
      action: 'submit', type, model: model.id, input: values, measures,
      ...(elements.length ? { elements } : {}),
      credits: price.credits, usd: price.usd, confirmed: true,
    }, signal, input)
    id = receipt.id
    if (!id) throw Error('ImagineArt did not return a request ID. Check its history before sending again.')
    onProgress('Request accepted. Waiting for ImagineArt…', id)
    await onAccepted?.(id)
    next = type === 'image' ? 3000 : 5000
  }
  const deadline = Date.now() + 600000
  while (Date.now() + next <= deadline) {
    if (next) await wait(next, signal)
    check()
    let result
    try {
      result = await runner.imagineart({ action: 'status', id }, signal)
    } catch (error) {
      if (error.status !== 429) throw error
      next = Math.max(type === 'image' ? 3000 : 5000, Number(error.retryAfter || 0) * 1000)
      if (Date.now() + next > deadline) throw error
      onProgress('ImagineArt is busy. Checking again in ' + Math.ceil(next / 1000) + ' seconds.', id)
      continue
    }
    if (result.status === 'completed') return result
    if (result.status === 'failed') {
      const message = result.message || 'Generation failed. ImagineArt refunds failed generations. Review the settings and try again.'
      throw Object.assign(Error(message), { failed: true })
    }
    if (!['pending', 'processing'].includes(result.status))
      throw Error('ImagineArt did not confirm the state of this run. Resume checks in a moment.')
    onProgress(result.status === 'pending' ? 'Queued at ImagineArt…' : 'Generating…', id)
    type = result.type || type
    next = type === 'image' ? 3000 : 5000
  }
  throw Error('No final result after ten minutes. Resume checks later to avoid starting a second run.')
}
