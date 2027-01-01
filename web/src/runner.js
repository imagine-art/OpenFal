import { studioSetup } from './studio-setup.js'
import { readyName } from './model-choice.js'
import { realtime, streamFrames } from './console/live.js'
import { setupChooser } from './chooser'
const sessionInfo =
  globalThis.location?.protocol === 'http:' && globalThis.location?.hostname === '127.0.0.1'
    ? globalThis.__OPEN_STUDIO__
    : null
const local = !!sessionInfo?.token && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(sessionInfo.origin)
if (local) Reflect.deleteProperty(globalThis, '__OPEN_STUDIO__')
const origin = local ? sessionInfo.origin : 'http://127.0.0.1:8789'
export const generateUrl = origin + '/generate'
export async function request(token, path, body, signal) {
  // A public page can be paired with a runner for other tools. Only the
  // launcher session may use ImagineArt, including the older image routes.
  const imagineart = path.startsWith('/imagineart') ||
    (['/hosted-image', '/generate'].includes(path) && body?.provider === 'imagineart')
  if (imagineart && (!local || !token))
    throw Object.assign(Error('Open the local app and reconnect to use ImagineArt.'), { notSubmitted: true })
  const upload = path === '/imagineart/upload'
  const response = await fetch(origin + path, {
    signal,
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, ...(body && { 'Content-Type': upload ? body.type : 'application/json' }) },
    mode: 'cors',
    redirect: 'error',
    cache: 'no-store',
    body: upload ? body : body && JSON.stringify(body),
  }).catch(() => {
    signal?.throwIfAborted()
    throw new Error(
      'Open the local app and allow this browser to connect, then try again. A previous job may still finish.',
    )
  })
  if (response.ok && path === '/training' && response.headers.get('Content-Type') === 'application/octet-stream')
    return response.blob()
  if (response.ok && path === '/imagineart/result') return response.blob()
  const result = await response.json()
  const failedJob = path === '/imagineart' && result.status === 'failed' && result.id
  if (!response.ok || (result.error && path !== '/status' && path !== '/control' && !failedJob)) {
    const error = new Error(result.error || 'Runner error ' + response.status)
    if ((imagineart || path === '/hosted-image') && result.notSubmitted === true) error.notSubmitted = true
    if (imagineart) {
      error.status = response.status
      if (result.code != null) error.code = result.code
      if (result.replaced_by) error.replaced_by = result.replaced_by
      const wait = result.retryAfter ?? response.headers.get('Retry-After')
      if (wait != null && Number.isFinite(Number(wait)) && Number(wait) >= 0) error.retryAfter = Number(wait)
    }
    throw error
  }
  return result
}

export function setupRunner(onStatus) {
  const $ = (selector) => document.querySelector(selector)
  const choice = setupChooser($, async (body) => {
    const active = session
    showError(null)
    try {
      await request(token, '/install', body)
      if (active === session) await refresh()
    } catch (error) {
      if (active === session) showError(error)
    }
  })
  let token,
    status,
    timer,
    session = 0,
    openingUntil = 0
  const showError = (e) => {
    $('#setupError').hidden = !e
    $('#setupError').textContent = e?.message || ''
  }
  const button = (text, handler) => {
    const b = document.createElement('button')
    b.textContent = text
    b.className = 'primary'
    b.onclick = handler
    return b
  }
  function draw(next) {
    status = next
    $('#hardware').hidden = !next
    $('#pair').hidden = local || !!next
    if (local) $('#reconnect').hidden = !!next
    $('#connection').textContent = next ? 'Connected' : 'Choose model'
    $('#connect').classList.toggle('active', !!next)
    onStatus(next)
    choice.update(next)
    if (!next) return
    $('#machine').textContent = [
      next.gpu || 'CPU',
      next.memoryGB + ' GB memory',
      next.unified || !next.vramGB ? '' : next.vramGB + ' GB VRAM',
      next.diskGB != null ? next.diskGB + ' GB free' : '',
      next.comfy ? 'ComfyUI online' : 'ComfyUI offline',
      'Provider keys · ' + (next.providers.filter((id) => id !== 'comfyui').join(', ') || 'none'),
    ]
      .filter(Boolean)
      .join('  /  ')
    if (next.error) showError(new Error(next.error))
  }
  async function refresh(candidate = token) {
    clearTimeout(timer)
    const active = ++session
    showError(null)
    $('#pair button').disabled = $('#refresh').disabled = true
    try {
      const next = await request(candidate, '/status')
      if (active !== session) return
      token = candidate
      $('#token').value = ''
      draw(next)
      if (next.installing) timer = setTimeout(() => refresh(), 1500)
      else if (next.desktop === 'opening' && Date.now() < openingUntil)
        timer = setTimeout(() => refresh(), 2000)
      else openingUntil = 0
    } catch (e) {
      if (active === session) showError(e)
    } finally {
      $('#pair button').disabled = $('#refresh').disabled = false
    }
  }
  const simple = studioSetup({
    name: 'OpenFal', dialog: $('body > dialog'), advanced: $('body > dialog .body'), status: () => status,
    readyLocal: () => readyName(status),
    use(id, video) {
      $('body > dialog').close()
      location.hash = id === 'imagineart' ? 'imagineart' : video ? 'tools/ai-video-generator' : 'playground/' + id
    },
  })
  function open(manual = false) {
    simple(manual === true ? 'fal' : undefined)
    choice.select(manual === true)
    $('body > dialog').showModal()
    if (token) refresh()
  }
  $('#startComfy').onclick = async (event) => {
    const button = event.currentTarget
    if (!local || !token || status?.desktop !== 'start' || button.disabled) return
    button.disabled = true
    const active = session
    try {
      await request(token, '/start-comfy', {})
      if (active !== session) return
      openingUntil = Date.now() + 65000
      await refresh()
    } catch (e) {
      if (active === session) showError(e)
    } finally {
      button.disabled = false
    }
  }
  $('#connect').onclick = open
  $('#close').onclick = () => $('body > dialog').close()
  $('#pair').onsubmit = (e) => {
    e.preventDefault()
    refresh($('#token').value.trim())
  }
  $('#refresh').onclick = $('#checkAgain').onclick = () => refresh()
  if (local) {
    $('#pair').hidden = true
    const reconnect = button('Reconnect this computer', () => refresh(sessionInfo.token))
    reconnect.id = 'reconnect'
    $('#pair').before(reconnect)
    refresh(sessionInfo.token)
  }
  $('#disconnect').onclick = () => {
    clearTimeout(timer)
    session++
    token = undefined
    draw(null)
    showError(null)
  }
  return {
    open,
    localApp: local,
    get status() {
      return status
    },
    media: (body) => request(token, '/media', body),
    hosted: (body) => request(token, '/hosted-image', body),
    imagineart: (body, signal) => request(token, '/imagineart', body, signal),
    imagineartUpload: (file, signal) => request(token, '/imagineart/upload', file, signal),
    imagineartResult: (body, signal) => request(token, '/imagineart/result', body, signal),
    localTrain: (body, signal) => request(token, '/training', body, signal),
    agent: (body) => request(token, '/agent', body),
    sdkGrants: body => request(token, '/sdk/grants', body),
    gpu: (body, signal) => request(token, '/gpu', body, signal),
    deviceStatus: () => request(token, '/status'),
    localVideo: (body) => request(token, '/local-video', body),
    upscale: (image, signal) => request(token, '/upscale', { image }, signal),
    setupUpscaler: (action, signal) => request(token, '/upscale', { action }, signal),
    checkComfy: () => request(token, '/check-comfy', {}),
    estimate: (body) => request(token, '/estimate', body),
    platform: (body, signal) => fetch(origin + '/platform', {
      method: 'POST', signal, redirect: 'error', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    assetLinks: (body) => request(token, '/asset-links', body),
    async streamWorkflow(body, signal, receive) {
      const { readEvents } = await import('./workflows/events.js')
      const response = await fetch(origin + '/workflow-stream', {
        method: 'POST', signal, redirect: 'error', cache: 'no-store',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      return readEvents(response, receive)
    },
    workflows: (path, body, signal) => request(token, '/workflows' + path, body, signal),
    realtime: (...args) => realtime(origin, token, ...args),
    streamFrames: (options) => streamFrames(origin, token, options),
    control: (body) => request(token, '/control', body),
    refresh,
    inference: (body, signal) => request(token, '/inference', body, signal),
    generate: (body, signal) => request(token, '/generate', body, signal),
  }
}
