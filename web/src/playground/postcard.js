import { fileData } from '../console/file-data.js'
import { editHistory, projectPicker } from '../media/projects.js'
import { drawLandscape, landscape } from '../landscape.js'

// A photo belongs only to the local editor. Keep it out of provider inputs,
// request previews, and links to this playground.
async function openPhoto(data, photo = new Image()) {
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(data))
    throw Error('Add a JPEG, PNG or WebP from your device.')
  if (photo.getAttribute('src') !== data) photo.src = data
  await photo.decode().catch(() => { throw Error('This picture could not open. Choose a different photo.') })
  if (photo.naturalWidth * photo.naturalHeight > 24000000)
    throw Error('Choose an image smaller than 24 megapixels.')
  return photo
}

export async function renderPostcard(body) {
  if (!body.photo) return landscape(body)
  return landscape({ ...body, layer: await openPhoto(body.photo) })
}

export function postcardEditor({ examples, params, update, showResult, error, isBusy }) {
  const $ = (s) => document.querySelector(s)
  const form = $('#input')
  const panel = $('#postcard')
  const toolbar = $('#postcard-actions')
  const message = $('#postcard-message')
  const overlay = $('#postcard-photo')
  const opacity = $('#postcard-opacity')
  const scene = $('#postcard-scene')
  const sceneBar = $('.postcard-bar')
  const projects = $('#postcard-projects')
  const thumb = $('#postcard-thumb')
  const active = () => $('#playground').dataset.engine === 'browser'
  let photo = null, history, events, ticket = 0, pending, timer, guided = false
  let suspended = false, interrupted = false
  let sceneKey, drawing, updating = false
  const note = (text) => { message.textContent = text }
  const state = () => ({
    prompt: $('#prompt').value, seed: $('#seed').value, ratio: form.elements.ratio.value,
    photo, opacity: opacity.value,
  })
  const step = (made = false) => {
    $('#postcard-guide').textContent = made
      ? 'Your postcard is ready. Choose Download to keep it or Edit image to crop it.'
      : 'Pick a scene, add an optional photo and choose Make postcard. It stays in this browser.'
  }
  function sync() {
    scene.value = String(examples.indexOf($('#prompt').value))
    $('#postcard-layer').hidden = !photo
    if (!photo) thumb.removeAttribute('src')
    else if (thumb.getAttribute('src') !== photo.data) thumb.src = photo.data
    $('#postcard-percent').textContent = opacity.value + '%'
  }
  function refresh() {
    if (!active()) return
    cancelPreview()
    const version = ticket
    sync()
    step()
    $('#error').hidden = true
    update()
    $('#download').hidden = $('#pg-edit').hidden = true
    if (!form.checkValidity() || !$('#prompt').value.trim()) {
      showResult(null)
      $('#status').textContent = 'Enter a description and a whole variation number from 0 to 2147483647.'
      return
    }
    updating = true
    $('#status').textContent = 'Updating preview…'
    timer = setTimeout(async () => {
      try {
        const body = params()
        if (body.photo) await openPhoto(body.photo, thumb)
        if (version !== ticket || !active()) return
        const key = JSON.stringify([body.width, body.height, body.seed, body.prompt])
        if (!drawing || sceneKey !== key) {
          drawing = drawLandscape(body)
          sceneKey = key
        }
        const image = landscape({ ...body, layer: body.photo ? thumb : null }, undefined, drawing)
        showResult({ image, info: 'Preview · ' + body.width + ' × ' + body.height })
      } catch (e) {
        if (version === ticket && active()) {
          showResult(null)
          $('#status').textContent = 'Preview unavailable'
          error(e.message)
        }
      } finally {
        if (version === ticket) updating = false
      }
    }, 180)
  }
  function apply(value) {
    $('#prompt').value = value.prompt
    $('#seed').value = value.seed
    form.elements.ratio.value = value.ratio
    photo = value.photo
    opacity.value = value.opacity
    overlay.value = ''
    refresh()
  }
  function initialize(saved) {
    events?.abort()
    events = new AbortController()
    history = editHistory({ initial: state(), saved, apply, toolbar, signal: events.signal })
    sync()
  }
  function changed() {
    if (!active()) return
    history.commit(state())
    refresh()
  }
  function cancelPreview() {
    clearTimeout(timer)
    ++ticket
    updating = false
  }
  function controls(busy) {
    $('#pg-fields').inert = $('#reset').disabled = busy || isBusy()
    $('#run').disabled = busy || isBusy()
  }
  async function action(fn) {
    if (pending || isBusy()) return
    pending = new AbortController()
    const { signal } = pending
    controls(true)
    try {
      await fn(signal)
    } catch (e) {
      if (!signal.aborted) note(e.message)
    } finally {
      if (pending?.signal === signal) {
        pending = null
        controls(false)
      }
    }
  }
  const clearName = projectPicker({
    root: projects, tool: 'postcard', status: note, action,
    snapshot() {
      if (!form.reportValidity() || !$('#prompt').value.trim())
        throw Error('Enter a description and a whole variation number from 0 to 2147483647, then save again.')
      history.commit(state())
      return { ...history.snapshot(), view: $('#request').hidden ? 'preview' : 'request' }
    },
    async restore(data, signal) {
      if (data.value.photo) await openPhoto(data.value.photo.data)
      if (signal.aborted) return
      initialize(data)
      $(data.view === 'request' ? '#api' : '#preview').click()
    },
  })
  panel.querySelector('input[type=text]').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    panel.querySelector('[data-save]').click()
  })
  overlay.onchange = () => {
    const file = overlay.files[0]
    overlay.value = ''
    if (!file) return
    action(async (signal) => {
      note('Opening photo…')
      const data = await fileData(file)
      if (!signal.aborted) await openPhoto(data)
      if (signal.aborted) return
      photo = { data }
      note('Your photo stays on this device.')
      changed()
    })
  }
  $('#postcard-remove').onclick = () => {
    photo = null
    note('')
    changed()
  }
  scene.onchange = () => {
    $('#prompt').value = examples[Number(scene.value)]
    changed()
  }
  form.addEventListener('input', ({ target }) => {
    if (target.matches('#prompt,#seed,[name=ratio]')) changed()
    if (target === opacity) refresh()
  })
  opacity.onchange = changed
  function leave() {
    if (pending) {
      pending.abort()
      pending = null
      controls(false)
      note('Reopen the project to check the last save.')
    }
    interrupted ||= updating
    cancelPreview()
    drawing = null
  }
  function setLayer(body) {
    if (!body.photo) photo = null
    else if (photo?.data !== body.photo) photo = { data: body.photo }
    opacity.value = body.opacity ?? 40
    overlay.value = ''
  }
  initialize()
  return {
    changed, cancelPreview, step, leave,
    get guided() { return guided },
    get pending() { return !!pending },
    get layer() { return photo ? { photo: photo.data, opacity: Number(opacity.value) } : {} },
    restoreLayer(body) {
      setLayer(body)
      changed()
    },
    select(first) {
      if (!active()) {
        leave()
        suspended = true
        sceneBar.remove()
        projects.remove()
      } else {
        if (!sceneBar.parentNode) toolbar.append(sceneBar)
        if (!projects.parentNode) message.before(projects)
        if (suspended) {
          suspended = false
          apply(history.snapshot().value)
        } else if (interrupted) {
          refresh()
        }
      }
      interrupted = false
      guided = first && active()
      toolbar.hidden = panel.hidden = !active()
      $('#postcard-guide').hidden = !guided
      if (guided) {
        step()
        $('#pg-fields').scrollTop = 0
      }
      if (active()) sync()
    },
    reopen(body) {
      note('')
      interrupted = false
      setLayer(body)
      cancelPreview()
      clearName()
      initialize()
    },
    reset() {
      photo = null
      opacity.value = 40
      note('')
      changed()
    },
  }
}
